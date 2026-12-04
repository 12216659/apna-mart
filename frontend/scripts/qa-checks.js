#!/usr/bin/env node
// F12 QA pass: static checks that Jest doesn't cover. Run with `npm run qa`.
// Exits non-zero (and prints what's wrong) if any check fails, so it can also run in CI.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
let failed = false;

function fail(title, lines) {
  failed = true;
  console.log(`\n✗ ${title}`);
  lines.forEach((l) => console.log(`  ${l}`));
}
function pass(title) {
  console.log(`✓ ${title}`);
}

function walk(dir, exts, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '__tests__' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, exts, out);
    else if (exts.includes(path.extname(name))) out.push(full);
  }
  return out;
}

const jsFiles = walk(SRC, ['.js']);
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');

// 1. Translation keys: every language file has exactly the same keys (no missing/extra strings).
(function checkI18nParity() {
  const dir = path.join(SRC, 'i18n');
  const langs = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  function flat(obj, prefix = '', out = {}) {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix + k;
      if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key + '.', out);
      else out[key] = true;
    }
    return out;
  }
  const keysByLang = {};
  for (const f of langs) keysByLang[f] = flat(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')));
  const base = langs[0];
  const baseKeys = Object.keys(keysByLang[base]);
  const problems = [];
  for (const lang of langs.slice(1)) {
    const missing = baseKeys.filter((k) => !keysByLang[lang][k]);
    const extra = Object.keys(keysByLang[lang]).filter((k) => !keysByLang[base][k]);
    if (missing.length) problems.push(`${lang} is missing ${missing.length} key(s): ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ', …' : ''}`);
    if (extra.length) problems.push(`${lang} has ${extra.length} extra key(s) not in ${base}: ${extra.slice(0, 8).join(', ')}${extra.length > 8 ? ', …' : ''}`);
  }
  if (problems.length) fail(`i18n key parity (${langs.join(', ')})`, problems);
  else pass(`i18n key parity: ${langs.join(', ')} all have the same ${baseKeys.length} keys`);
})();

// 2. Every t('key...') / t(`key...`) literal used in code actually exists in en.json.
(function checkUsedKeysExist() {
  const en = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n', 'en.json'), 'utf-8'));
  // i18next pluralization: t('a.b', {count}) resolves to a.b_one / a.b_other / a.b_zero etc,
  // never a literal "a.b" key, so accept any of those suffixed forms too.
  const PLURAL_SUFFIXES = ['_zero', '_one', '_two', '_few', '_many', '_other'];
  const has = (key) => {
    const lookup = (k) => {
      const parts = k.split('.');
      let node = en;
      for (const p of parts) {
        if (node && typeof node === 'object' && p in node) node = node[p];
        else return false;
      }
      return true;
    };
    return lookup(key) || PLURAL_SUFFIXES.some((s) => lookup(key + s));
  };
  const problems = [];
  for (const f of jsFiles) {
    const text = fs.readFileSync(f, 'utf-8');
    // Static t('a.b.c' ...) calls only — a template literal with ${...} can't be checked here
    // and is skipped (those are checked at runtime by screensSmoke.test.js instead).
    for (const m of text.matchAll(/\bt\(\s*['"]([a-zA-Z][\w.]*)['"]/g)) {
      const key = m[1];
      if (!has(key)) problems.push(`${rel(f)}: t('${key}') — not in en.json`);
    }
  }
  if (problems.length) fail('Translation keys used in code exist in en.json', problems.slice(0, 40));
  else pass('Every static t(\'…\') key used in code exists in en.json');
})();

// 3. No hex colours outside the theme (the redesign's whole point was one source of truth).
(function checkHardcodedColors() {
  const allow = [
    path.join(SRC, 'theme'),
    path.join(SRC, 'components', 'map'), // marker/tile colours, not UI chrome
    path.join(SRC, 'services', 'devMocks'), // dev-only placeholder art
  ];
  const problems = [];
  for (const f of jsFiles) {
    if (allow.some((a) => f.startsWith(a))) continue;
    if (f.includes('__tests__') || f.endsWith('webMapHtml.js') || f.endsWith('markers.js')) continue;
    const text = fs.readFileSync(f, 'utf-8');
    for (const m of text.matchAll(/#[0-9A-Fa-f]{6}\b/g)) problems.push(`${rel(f)}: ${m[0]}`);
  }
  if (problems.length) fail('No hard-coded hex colours outside src/theme', problems.slice(0, 40));
  else pass('No hard-coded hex colours outside src/theme');
})();

// 4. testID collisions: a static testID="..." string repeated in two *different* components
//    almost always means a copy-pasted row that forgot to make the id unique (dynamic
//    `${id}`-based testIDs are fine and excluded).
(function checkDuplicateTestIds() {
  const owners = new Map(); // literal testID -> Set(file)
  for (const f of jsFiles) {
    const text = fs.readFileSync(f, 'utf-8');
    for (const m of text.matchAll(/testID=["']([^"'{}]+)["']/g)) {
      const id = m[1];
      if (!owners.has(id)) owners.set(id, new Set());
      owners.get(id).add(rel(f));
    }
  }
  const problems = [];
  for (const [id, files] of owners) {
    if (files.size > 1) problems.push(`"${id}" used in: ${[...files].join(', ')}`);
  }
  if (problems.length) fail('Static testID reused across different files', problems);
  else pass('No static testID is reused across different files');
})();

// 5. Every screen file exports at least one component (default, or named — some files bundle
//    several related screens as named exports, e.g. AdminListsScreens.js). Catches a screen file
//    that exports nothing a navigator could ever render.
(function checkScreenDefaultExports() {
  const screenFiles = jsFiles.filter((f) => /[\\/]screens[\\/]/.test(f) && !/index\.js$/.test(f));
  const problems = [];
  for (const f of screenFiles) {
    const text = fs.readFileSync(f, 'utf-8');
    if (!/export default|export function [A-Z]/.test(text)) problems.push(rel(f));
  }
  if (problems.length) fail('Screen files with no exported component', problems);
  else pass(`All ${screenFiles.length} screen files export at least one component`);
})();

console.log('');
if (failed) {
  console.log('QA checks FAILED — see ✗ items above.');
  process.exit(1);
} else {
  console.log('All QA checks passed.');
}
