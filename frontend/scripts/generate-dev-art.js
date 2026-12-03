/* eslint-disable */
// Generates ORIGINAL vector illustrations (no stock photos, no brand marks, no text) for the
// dev mock catalogue: products, categories, store fronts/logos and banner art.
// Output: assets/dev-catalog/*.png – used only by the dev mock backend (src/services/devMocks).
//
// Usage (needs the `sharp` renderer, not a project dependency):
//   npm i --no-save sharp   (or point SHARP_DIR at a folder where sharp is installed)
//   node scripts/generate-dev-art.js
const path = require('path');
const fs = require('fs');
const sharp = require(process.env.SHARP_DIR ? path.join(process.env.SHARP_DIR, 'node_modules', 'sharp') : 'sharp');

const OUT = path.join(__dirname, '..', 'assets', 'dev-catalog');
fs.mkdirSync(OUT, { recursive: true });

// ---------- helpers ----------
let gid = 0;
const uid = (p) => `${p}${(gid += 1)}`;
const shadow = (cx = 256, cy = 452, rx = 150, ry = 18) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#000" opacity="0.10"/>`;
const lin = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const rad = (id, a, b) => `<radialGradient id="${id}" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const shine = (x, y, rx, ry, rot = -30, o = 0.45) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" opacity="${o}" transform="rotate(${rot} ${x} ${y})"/>`;

// Round fruit/veg with calyx
function roundFruit(cx, cy, r, c1, c2, calyx = '#2E8B3A', stem = true) {
  const g = uid('rf');
  return `<defs>${rad(g, c1, c2)}</defs>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${g})"/>
    ${shine(cx - r * 0.35, cy - r * 0.35, r * 0.28, r * 0.14)}
    ${stem ? `<path d="M${cx} ${cy - r * 0.85} l${-r * 0.32} ${-r * 0.12} l${r * 0.18} ${r * 0.2} l${-r * 0.05} ${r * 0.22} l${r * 0.19} ${-r * 0.17} l${r * 0.19} ${r * 0.17} l${-r * 0.05} ${-r * 0.22} l${r * 0.18} ${-r * 0.2} z" fill="${calyx}"/>` : ''}`;
}

// Generic pouch/bag (pillow pack) with a label window and a motif drawn inside
function bag({ body, dark, label = '#FFFFFF', motif = '', w = 250, h = 300, x = 131, y = 120, top = '#FFFFFF' }) {
  const g = uid('bg');
  return `<defs>${lin(g, body, dark, 1, 1)}</defs>
    ${shadow(256, y + h + 14, w * 0.6, 16)}
    <path d="M${x + 10} ${y + 30} Q${x} ${y + h / 2} ${x + 12} ${y + h} L${x + w - 12} ${y + h} Q${x + w} ${y + h / 2} ${x + w - 10} ${y + 30} Z" fill="url(#${g})"/>
    <rect x="${x + 4}" y="${y}" width="${w - 8}" height="34" rx="6" fill="${dark}"/>
    <path d="M${x + 8} ${y + 34} ${Array.from({ length: 12 }, (_, i) => `l${(w - 16) / 24} 8 l${(w - 16) / 24} -8`).join(' ')}" fill="none" stroke="${top}" stroke-width="3" opacity="0.6"/>
    <rect x="${x + 34}" y="${y + 78}" width="${w - 68}" height="${h - 130}" rx="${(w - 68) / 2.4}" fill="${label}" opacity="0.95"/>
    <g>${motif}</g>
    ${shine(x + 44, y + h / 2, 10, 70, 0, 0.25)}`;
}

function bottle({ liquid, liquid2, cap = '#E23B3B', label = '#FFFFFF', motif = '', x = 186, w = 140 }) {
  const g = uid('bt');
  return `<defs>${lin(g, liquid, liquid2, 1, 0)}</defs>
    ${shadow(256, 456, 110, 16)}
    <rect x="${x + w / 2 - 26}" y="70" width="52" height="46" rx="8" fill="${cap}"/>
    <path d="M${x + w / 2 - 22} 116 L${x + w / 2 - 22} 150 Q${x} 170 ${x} 220 L${x} 420 Q${x} 446 ${x + 26} 446 L${x + w - 26} 446 Q${x + w} 446 ${x + w} 420 L${x + w} 220 Q${x + w} 170 ${x + w / 2 + 22} 150 L${x + w / 2 + 22} 116 Z" fill="url(#${g})"/>
    <rect x="${x + 12}" y="250" width="${w - 24}" height="120" rx="14" fill="${label}"/>
    <g>${motif}</g>
    ${shine(x + 30, 300, 9, 80, 0, 0.35)}`;
}

function jar({ fill, fill2, lid = '#C0392B', label = '#FFF7E6', motif = '' }) {
  const g = uid('jr');
  return `<defs>${lin(g, fill, fill2, 1, 0)}</defs>
    ${shadow(256, 452, 130, 16)}
    <rect x="150" y="128" width="212" height="54" rx="14" fill="${lid}"/>
    <rect x="160" y="176" width="192" height="12" fill="#000" opacity="0.12"/>
    <path d="M146 188 L366 188 Q384 200 384 230 L384 410 Q384 446 348 446 L164 446 Q128 446 128 410 L128 230 Q128 200 146 188 Z" fill="url(#${g})"/>
    <rect x="150" y="260" width="212" height="120" rx="18" fill="${label}"/>
    <g>${motif}</g>
    ${shine(158, 300, 10, 70, 0, 0.35)}`;
}

function box({ face, side, top, motif = '', x = 150, y = 150, w = 200, h = 270, d = 48 }) {
  return `${shadow(256 + d / 2, y + h + 16, w * 0.7, 16)}
    <path d="M${x} ${y} L${x + d} ${y - d * 0.6} L${x + w + d} ${y - d * 0.6} L${x + w} ${y} Z" fill="${top}"/>
    <path d="M${x + w} ${y} L${x + w + d} ${y - d * 0.6} L${x + w + d} ${y + h - d * 0.6} L${x + w} ${y + h} Z" fill="${side}"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${face}"/>
    <g>${motif}</g>`;
}

// ---------- motifs ----------
const wheat = (cx, cy, s = 1, c = '#C8922E') =>
  `<g transform="translate(${cx} ${cy}) scale(${s})"><path d="M0 70 L0 -60" stroke="${c}" stroke-width="5"/>${[-50, -30, -10, 10, 30]
    .map((y) => `<ellipse cx="-12" cy="${y}" rx="8" ry="16" fill="${c}" transform="rotate(-30 -12 ${y})"/><ellipse cx="12" cy="${y}" rx="8" ry="16" fill="${c}" transform="rotate(30 12 ${y})"/>`)
    .join('')}<ellipse cx="0" cy="-66" rx="7" ry="14" fill="${c}"/></g>`;
const grains = (cx, cy, c = '#F5F1E6', stroke = '#D8CFB8') =>
  Array.from({ length: 14 }, (_, i) => {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = 12 + (i % 5) * 9;
    return `<ellipse cx="${cx + Math.cos(a) * r}" cy="${cy + Math.sin(a) * r * 0.7}" rx="7" ry="13" fill="${c}" stroke="${stroke}" stroke-width="2" transform="rotate(${i * 40} ${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r * 0.7})"/>`;
  }).join('');
const dots = (cx, cy, c, n = 16, spread = 40, rr = 8) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = Math.sqrt(i / n) * spread;
    return `<circle cx="${cx + Math.cos(a) * r}" cy="${cy + Math.sin(a) * r * 0.75}" r="${rr}" fill="${c}"/>`;
  }).join('');
const leaf = (x, y, s = 1, c = '#2E9E4F', rot = 0) => `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${s})" d="M0 0 C20 -30 60 -30 80 0 C60 30 20 30 0 0 Z" fill="${c}"/><path transform="translate(${x} ${y}) rotate(${rot}) scale(${s})" d="M4 0 L76 0" stroke="#fff" stroke-width="3" opacity="0.5"/>`;
const bubbles = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="24" fill="#fff" opacity="0.9"/><circle cx="${cx + 34}" cy="${cy - 20}" r="14" fill="#fff" opacity="0.8"/><circle cx="${cx - 30}" cy="${cy - 26}" r="10" fill="#fff" opacity="0.8"/>`;

// ---------- products (512 x 512) ----------
const PRODUCTS = {
  p_tomato: () => `${shadow()}${roundFruit(196, 320, 110, '#FF6B57', '#C8261A')}${roundFruit(330, 300, 92, '#FF7A66', '#D02E20')}`,
  p_onion: () => {
    const g = uid('on');
    const onion = (cx, cy, r) => `<path d="M${cx} ${cy - r * 1.25} C${cx + r * 0.15} ${cy - r} ${cx + r} ${cy - r * 0.7} ${cx + r} ${cy} C${cx + r} ${cy + r * 0.8} ${cx + r * 0.5} ${cy + r} ${cx} ${cy + r} C${cx - r * 0.5} ${cy + r} ${cx - r} ${cy + r * 0.8} ${cx - r} ${cy} C${cx - r} ${cy - r * 0.7} ${cx - r * 0.15} ${cy - r} ${cx} ${cy - r * 1.25} Z" fill="url(#${g})"/>
      <path d="M${cx - r * 0.5} ${cy - r * 0.55} Q${cx - r * 0.75} ${cy} ${cx - r * 0.45} ${cy + r * 0.75} M${cx} ${cy - r * 0.9} L${cx} ${cy + r} M${cx + r * 0.5} ${cy - r * 0.55} Q${cx + r * 0.75} ${cy} ${cx + r * 0.45} ${cy + r * 0.75}" stroke="#fff" stroke-width="3" opacity="0.35" fill="none"/>
      <path d="M${cx - 6} ${cy + r} q6 18 12 0" stroke="#C9A37A" stroke-width="4" fill="none"/>`;
    return `<defs>${rad(g, '#C25A86', '#7A2050')}</defs>${shadow()}${onion(200, 300, 104)}${onion(330, 320, 86)}`;
  },
  p_potato: () => {
    const g = uid('po');
    const potato = (cx, cy, rx, ry, rot) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${g})" transform="rotate(${rot} ${cx} ${cy})"/>${[[-30, -10], [20, 15], [40, -20], [-10, 25]].map(([dx, dy]) => `<circle cx="${cx + dx}" cy="${cy + dy}" r="4" fill="#8A5A2B" opacity="0.6"/>`).join('')}`;
    return `<defs>${rad(g, '#E9C189', '#A8743E')}</defs>${shadow()}${potato(200, 320, 120, 84, -15)}${potato(330, 300, 96, 70, 20)}`;
  },
  p_banana: () => {
    const g = uid('bn');
    const b = (rot) => `<path transform="rotate(${rot} 256 380)" d="M150 200 C150 330 260 410 380 380 C390 377 392 368 384 364 C280 360 210 300 190 200 C188 186 152 186 150 200 Z" fill="url(#${g})" stroke="#C99A1A" stroke-width="3"/>`;
    return `<defs>${lin(g, '#FFE45C', '#F2B90F', 1, 1)}</defs>${shadow()}${b(-14)}${b(0)}${b(14)}<rect x="146" y="176" width="34" height="34" rx="8" fill="#7A5A18"/>`;
  },
  p_apple: () => `${shadow()}${roundFruit(200, 310, 112, '#FF5A5F', '#B0141E', '#5B3A1E', false)}${roundFruit(330, 330, 90, '#7FD15A', '#3E9A2A', '#5B3A1E', false)}<path d="M200 200 q4 -30 -6 -46" stroke="#5B3A1E" stroke-width="8" fill="none" stroke-linecap="round"/>${leaf(204, 172, 0.7, '#2E9E4F', -20)}<path d="M330 242 q4 -24 -4 -38" stroke="#5B3A1E" stroke-width="7" fill="none" stroke-linecap="round"/>`,
  p_coriander: () => `${shadow()}<path d="M256 450 L230 300 M256 450 L256 280 M256 450 L284 300 M256 450 L210 330 M256 450 L304 330" stroke="#3E8E3A" stroke-width="7"/>${[[190, 250], [240, 210], [300, 220], [330, 270], [170, 300], [220, 280], [280, 270], [250, 330], [320, 320], [200, 350]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${34 + (i % 3) * 6}" fill="${['#3FAE49', '#2E9E4F', '#58C05B'][i % 3]}"/>`)
    .join('')}<rect x="232" y="390" width="48" height="22" rx="6" fill="#E85D3A"/>`,
  p_milk: () => {
    const g = uid('mk');
    return `<defs>${lin(g, '#FFFFFF', '#DCE8F5', 1, 0)}</defs>${shadow()}<path d="M150 140 L362 140 L380 420 Q380 446 352 446 L160 446 Q132 446 132 420 Z" fill="url(#${g})" stroke="#BFD3E8" stroke-width="3"/><path d="M150 140 L362 140 L356 110 L156 110 Z" fill="#2F6DB5"/><path d="M140 300 Q256 260 372 300 L376 360 Q256 320 136 360 Z" fill="#2F6DB5"/><path d="M256 190 C236 220 226 236 226 252 a30 30 0 0 0 60 0 C286 236 276 220 256 190 Z" fill="#7FB2E5"/>`;
  },
  p_curd: () => `${shadow(256, 446, 130)}<path d="M140 200 L372 200 L346 430 Q344 446 326 446 L186 446 Q168 446 166 430 Z" fill="#FFFFFF" stroke="#E3E7E3" stroke-width="3"/><ellipse cx="256" cy="200" rx="118" ry="26" fill="#F1F5F9" stroke="#D7DEE5" stroke-width="3"/><path d="M152 260 L360 260 L352 340 L160 340 Z" fill="#E23B3B"/><circle cx="256" cy="300" r="26" fill="#fff"/><path d="M190 200 q30 -20 66 -4 q40 -16 66 4" fill="#fff"/>`,
  p_paneer: () => `${shadow()}<rect x="110" y="330" width="300" height="70" rx="16" fill="#C98B55"/><path d="M150 230 L330 230 L380 290 L200 290 Z" fill="#FFFDF5"/><path d="M200 290 L380 290 L380 340 L200 340 Z" fill="#F1E9D2"/><path d="M150 230 L200 290 L200 340 L150 280 Z" fill="#E6DCC0"/>${[[220, 250], [290, 262], [330, 248], [250, 272]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#E8DDC0"/>`).join('')}<rect x="120" y="280" width="54" height="54" rx="8" fill="#FFFDF5" stroke="#E6DCC0" stroke-width="3"/><rect x="390" y="270" width="46" height="46" rx="8" fill="#FFFDF5" stroke="#E6DCC0" stroke-width="3"/>`,
  p_eggs: () => {
    const egg = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="34" ry="42" fill="#F6E7D2"/>${shine(x - 10, y - 14, 9, 5)}`;
    return `${shadow()}<path d="M100 330 L412 330 L392 420 L120 420 Z" fill="#C9B79A"/>${[150, 220, 290, 360].map((x) => `<circle cx="${x}" cy="330" r="34" fill="#B8A486"/>`).join('')}${egg(150, 300)}${egg(220, 296)}${egg(290, 300)}${egg(360, 296)}${egg(185, 240)}${egg(325, 240)}`;
  },
  p_atta: () => bag({ body: '#F7D774', dark: '#D69E2E', label: '#FFF8E1', motif: wheat(256, 300, 1.1) }),
  p_rice: () => bag({ body: '#FFFFFF', dark: '#1F8A4C', label: '#E8F5EC', motif: grains(256, 300) }),
  p_toordal: () => bag({ body: '#FFD54A', dark: '#E08E0B', label: '#FFFBEA', motif: dots(256, 300, '#F2B705', 22, 52, 9) + dots(256, 300, '#E39B00', 8, 40, 6), w: 230, x: 141 }),
  p_sugar: () => bag({ body: '#EAF2FB', dark: '#8FB4DA', label: '#FFFFFF', motif: Array.from({ length: 18 }, (_, i) => `<rect x="${206 + (i % 6) * 18}" y="${262 + Math.floor(i / 6) * 22}" width="12" height="12" fill="#C9DDF2" transform="rotate(${i * 20} ${212 + (i % 6) * 18} ${268 + Math.floor(i / 6) * 22})"/>`).join('') }),
  p_oil: () => bottle({ liquid: '#FFE066', liquid2: '#F4B400', cap: '#E86A17', motif: `${Array.from({ length: 10 }, (_, i) => `<ellipse cx="256" cy="282" rx="9" ry="22" fill="#F4B400" transform="rotate(${i * 36} 256 310)"/>`).join('')}<circle cx="256" cy="310" r="18" fill="#7A4E12"/>` }),
  p_ghee: () => jar({ fill: '#FFD45C', fill2: '#E0A100', lid: '#2F6DB5', motif: `<path d="M256 284 C236 312 228 326 228 340 a28 28 0 0 0 56 0 C284 326 276 312 256 284 Z" fill="#F4B400"/>` }),
  p_turmeric: () => `${box({ face: '#F57C1F', side: '#C95E0E', top: '#FF9B4A', x: 170, y: 170, w: 170, h: 230, motif: `<rect x="186" y="230" width="138" height="110" rx="14" fill="#FFF3E0"/><path d="M206 320 Q256 250 304 320 Z" fill="#F2A900"/>` })}`,
  p_chips: () => bag({ body: '#FFD93D', dark: '#E53935', label: '#FFFFFF', w: 240, h: 300, x: 136, motif: `<path d="M210 300 C220 260 290 250 304 296 C310 330 250 350 222 330 Z" fill="#F7C548" stroke="#D99A1C" stroke-width="4"/>` }),
  p_biscuit: () => {
    const bisc = (x, y) => `<circle cx="${x}" cy="${y}" r="62" fill="#E7B46A" stroke="#C88D3E" stroke-width="6"/>${dots(x, y, '#C88D3E', 9, 40, 4)}`;
    return `${shadow()}<rect x="120" y="180" width="200" height="220" rx="24" fill="#2F6DB5"/><rect x="120" y="250" width="200" height="70" fill="#FFD54A"/>${bisc(330, 300)}${bisc(290, 380)}`;
  },
  p_namkeen: () => bag({ body: '#FF8A3D', dark: '#C2410C', label: '#FFF1E6', motif: Array.from({ length: 9 }, (_, i) => `<path d="M${196 + (i % 3) * 40} ${264 + Math.floor(i / 3) * 28} q10 -12 20 0 t20 0" stroke="#E0A400" stroke-width="6" fill="none" stroke-linecap="round"/>`).join('') }),
  p_tea: () => box({ face: '#B91C1C', side: '#7F1212', top: '#DC3B3B', motif: `<rect x="170" y="210" width="160" height="150" rx="16" fill="#FFF7ED"/>${leaf(210, 290, 1, '#2E7D32', -20)}${leaf(220, 300, 0.7, '#43A047', 25)}` }),
  p_coffee: () => jar({ fill: '#6D3F22', fill2: '#3E2210', lid: '#2B1A0E', label: '#F4E3C9', motif: `<ellipse cx="256" cy="320" rx="30" ry="42" fill="#6D3F22"/><path d="M256 282 Q240 320 256 358" stroke="#F4E3C9" stroke-width="6" fill="none"/>` }),
  p_juice: () => `${shadow(256, 456, 110)}<path d="M180 140 L332 140 L360 186 L360 440 L180 440 Z" fill="#FF9F1C"/><path d="M332 140 L360 186 L360 440 L332 420 Z" fill="#E07B00"/><path d="M180 140 L210 100 L300 100 L332 140 Z" fill="#FFC46B"/><rect x="236" y="70" width="12" height="40" rx="4" fill="#E53935"/>${roundFruit(240, 310, 54, '#FFB347', '#F57C00', '#2E8B3A', false)}${leaf(262, 252, 0.5, '#2E9E4F', -40)}`,
  p_bread: () => `${shadow()}<path d="M130 260 Q130 180 210 180 L330 180 Q400 180 400 250 L400 400 Q400 420 380 420 L150 420 Q130 420 130 400 Z" fill="#D9984A"/><path d="M150 270 Q150 210 210 210 L320 210 Q380 210 380 260 L380 400 L150 400 Z" fill="#F6DDB0"/><path d="M380 260 L420 260 L420 400 Q420 420 400 420 L380 420 Z" fill="#B8742E"/>${[0, 1, 2].map((i) => `<path d="M${200 + i * 60} 240 q20 30 0 60" stroke="#E7C48A" stroke-width="4" fill="none"/>`).join('')}`,
  p_rusk: () => `${shadow()}${[0, 1, 2, 3].map((i) => `<g transform="rotate(${-12 + i * 8} 256 330)"><rect x="${120 + i * 70}" y="${250 - (i % 2) * 20}" width="110" height="160" rx="22" fill="#E0A458" stroke="#B9772F" stroke-width="5"/>${dots(175 + i * 70, 330 - (i % 2) * 20, '#B9772F', 6, 30, 4)}</g>`).join('')}`,
  p_dish: () => `${shadow()}<rect x="140" y="260" width="232" height="150" rx="30" fill="#43A047"/><rect x="160" y="280" width="192" height="40" rx="14" fill="#66BB6A"/>${bubbles(300, 230)}${bubbles(190, 220)}<path d="M380 380 l40 -20 l10 30 l-40 20 z" fill="#FFCA28"/>`,
  p_detergent: () => box({ face: '#1E63D6', side: '#1347A3', top: '#4A86EA', motif: `<circle cx="250" cy="290" r="60" fill="#fff"/><circle cx="250" cy="290" r="44" fill="#FFD54A"/>${bubbles(250, 380)}` }),
  p_floor: () => bottle({ liquid: '#B37BEF', liquid2: '#7A3FC4', cap: '#2E7D32', label: '#F3E8FF', motif: `<path d="M216 340 Q256 270 296 340 Z" fill="#7A3FC4"/><circle cx="256" cy="300" r="10" fill="#B37BEF"/>` }),
};

// ---------- categories: compose product art ----------
const CATEGORIES = {
  cat_veg: ['p_tomato', 'p_banana', 'p_coriander'],
  cat_dairy: ['p_milk', 'p_eggs', 'p_paneer'],
  cat_staples: ['p_rice', 'p_atta', 'p_toordal'],
  cat_oil: ['p_oil', 'p_ghee', 'p_turmeric'],
  cat_snacks: ['p_chips', 'p_biscuit', 'p_namkeen'],
  cat_bev: ['p_juice', 'p_tea', 'p_coffee'],
  cat_bakery: ['p_bread', 'p_rusk', 'p_biscuit'],
  cat_home: ['p_detergent', 'p_floor', 'p_dish'],
};
const compose = ([a, b, c]) =>
  `<g transform="translate(-30 40) scale(0.62)">${PRODUCTS[b]()}</g><g transform="translate(220 40) scale(0.62)">${PRODUCTS[c]()}</g><g transform="translate(70 120) scale(0.72)">${PRODUCTS[a]()}</g>`;

// ---------- stores ----------
const STORES = {
  // Each front differs: window display, produce crates, door side.
  st_dev1: { awning: ['#E8541E', '#FFFFFF'], wall: '#FFF1E0', sign: '#E8541E', icon: 'basket', window: ['p_tomato', 'p_onion', 'p_potato'], crates: ['p_tomato', 'p_banana', 'p_onion'], doorLeft: false },
  st_dev2: { awning: ['#159447', '#FFFFFF'], wall: '#EAF7EF', sign: '#107438', icon: 'cart', window: ['p_atta', 'p_oil', 'p_rice'], crates: null, doorLeft: true, glass: true },
  st_dev3: { awning: ['#2F6DB5', '#FFFFFF'], wall: '#EAF1FB', sign: '#1F4F8A', icon: 'bag', window: ['p_detergent', 'p_floor', 'p_dish'], crates: null, doorLeft: false },
  st_dev4: { awning: ['#7A3FC4', '#FFFFFF'], wall: '#F3ECFC', sign: '#5B2B98', icon: 'store', window: ['p_milk', 'p_bread', 'p_eggs'], crates: ['p_apple', 'p_coriander', 'p_potato'], doorLeft: true },
};
const ICONS = {
  basket: (c) => `<path d="M70 110 L186 110 L170 186 Q168 196 158 196 L98 196 Q88 196 86 186 Z" fill="${c}"/><path d="M96 110 L128 64 L160 110" stroke="${c}" stroke-width="12" fill="none" stroke-linecap="round"/><circle cx="128" cy="150" r="10" fill="#fff"/>`,
  cart: (c) => `<path d="M58 78 L86 78 L106 162 L184 162 L198 104 L96 104" stroke="${c}" stroke-width="14" fill="none" stroke-linejoin="round" stroke-linecap="round"/><circle cx="112" cy="188" r="12" fill="${c}"/><circle cx="176" cy="188" r="12" fill="${c}"/>`,
  bag: (c) => `<path d="M72 96 L184 96 L196 200 Q197 208 189 208 L67 208 Q59 208 60 200 Z" fill="${c}"/><path d="M100 96 L100 84 Q100 56 128 56 Q156 56 156 84 L156 96" stroke="${c}" stroke-width="10" fill="none"/><path d="M72 96 L184 96 L182 116 L74 116 Z" fill="#fff" opacity="0.25"/>`,
  store: (c) => `<path d="M60 110 L76 70 L180 70 L196 110 Z" fill="${c}"/><rect x="72" y="110" width="112" height="86" rx="8" fill="${c}"/><rect x="112" y="140" width="32" height="56" rx="6" fill="#fff"/>`,
};
function storeLogo(s) {
  return svg(256, 256, `<circle cx="128" cy="128" r="124" fill="${s.wall}"/><circle cx="128" cy="128" r="124" fill="none" stroke="${s.sign}" stroke-width="6"/><g transform="translate(0 0)">${ICONS[s.icon](s.sign)}</g>`);
}
function storeCover(s, id) {
  const shelfColors = ['#FF6B57', '#FFD54A', '#43A047', '#2F6DB5', '#FF9F1C', '#B37BEF', '#E7B46A'];
  const seed = id.charCodeAt(id.length - 1);
  const stripes = Array.from({ length: 14 }, (_, i) => `<path d="M${i * 74} 120 L${i * 74 + 74} 120 L${i * 74 + 74} 160 Q${i * 74 + 37} 186 ${i * 74} 160 Z" fill="${s.awning[i % 2]}"/>`).join('');
  const doorX = s.doorLeft ? 90 : 760;
  const shelfX = s.doorLeft ? 300 : 90;
  const winX = s.doorLeft ? 650 : 400;
  const shelves = [0, 1, 2]
    .map((r) => Array.from({ length: 8 }, (_, i) => `<rect x="${shelfX + 18 + i * 32}" y="${206 + r * 52 - ((i * 7 + r * 3 + seed) % 4) * 6}" width="24" height="${34 + ((i * 7 + r * 3 + seed) % 4) * 6}" rx="4" fill="${shelfColors[(i + r * 2 + seed) % shelfColors.length]}"/>`).join('') + `<rect x="${shelfX + 10}" y="${244 + r * 52}" width="270" height="6" fill="#8D6E63"/>`)
    .join('');
  const windowItems = s.window.map((pid, i) => `<g transform="translate(${winX + 20 + i * 98} 196) scale(0.3)">${PRODUCTS[pid]()}</g>`).join('');
  const crates = s.crates
    ? s.crates.map((pid, i) => `<g transform="translate(${(s.doorLeft ? 300 : 90) + i * 100} 300)"><g transform="translate(4 -46) scale(0.18)">${PRODUCTS[pid]()}</g><rect x="0" y="40" width="92" height="56" rx="6" fill="#B07A45"/><path d="M0 58 H92 M0 76 H92" stroke="#8A5A2B" stroke-width="4"/></g>`).join('')
    : '';
  const door = s.glass
    ? `<rect x="${doorX}" y="190" width="170" height="210" rx="6" fill="#B3E5FC" stroke="#78909C" stroke-width="8"/><path d="M${doorX + 85} 190 V400" stroke="#78909C" stroke-width="6"/><path d="M${doorX + 20} 210 l40 60" stroke="#fff" stroke-width="8" opacity="0.6"/>`
    : `<rect x="${doorX}" y="200" width="150" height="200" rx="8" fill="#5D4037"/><rect x="${doorX + 14}" y="214" width="122" height="186" fill="#A1887F"/><circle cx="${doorX + 124}" cy="310" r="6" fill="#FFD54A"/>`;
  return svg(1024, 400, `<defs>${lin('sky', '#E8F6FF', '#FFFFFF')}</defs>
    <rect width="1024" height="400" fill="url(#sky)"/>
    <rect y="100" width="1024" height="300" fill="${s.wall}"/>
    <rect x="0" y="40" width="1024" height="80" fill="${s.sign}"/>
    <g transform="translate(470 40) scale(0.31)">${ICONS[s.icon]('#FFFFFF')}</g>
    ${stripes}
    ${s.crates ? '' : `<rect x="${shelfX}" y="190" width="290" height="180" rx="10" fill="#FFFFFF" stroke="#D7CCC8" stroke-width="6"/>${shelves}`}
    ${door}
    <rect x="${winX}" y="190" width="320" height="180" rx="10" fill="#FFFFFF" stroke="#D7CCC8" stroke-width="6"/>${windowItems}
    <rect x="${winX}" y="340" width="320" height="10" fill="#8D6E63"/>
    ${crates}
    <g transform="translate(${s.doorLeft ? 960 : 20} 300)"><rect x="0" y="40" width="50" height="60" rx="6" fill="#8D6E63"/><circle cx="25" cy="30" r="30" fill="#43A047"/><circle cx="10" cy="12" r="18" fill="#66BB6A"/></g>
    <rect y="392" width="1024" height="8" fill="#BCAAA4"/>`);
}

// ---------- banners (side art, 400 x 400) ----------
const BANNERS = {
  bn_veg: `<circle cx="200" cy="210" r="170" fill="#fff" opacity="0.15"/><g transform="translate(-20 0) scale(0.5)">${PRODUCTS.p_coriander()}</g><g transform="translate(150 10) scale(0.5)">${PRODUCTS.p_apple()}</g><g transform="translate(60 120) scale(0.6)">${PRODUCTS.p_tomato()}</g>`,
  bn_staples: `<circle cx="200" cy="210" r="170" fill="#fff" opacity="0.2"/><g transform="translate(-10 40) scale(0.55)">${PRODUCTS.p_rice()}</g><g transform="translate(160 40) scale(0.55)">${PRODUCTS.p_toordal()}</g><g transform="translate(70 110) scale(0.6)">${PRODUCTS.p_atta()}</g>`,
};

// ---------- render ----------
async function out(name, svgText, width) {
  await sharp(Buffer.from(svgText)).resize({ width }).png({ compressionLevel: 9, palette: true, quality: 90 }).toFile(path.join(OUT, `${name}.png`));
}

(async () => {
  for (const [id, fn] of Object.entries(PRODUCTS)) await out(id, svg(512, 512, fn()), 384);
  for (const [id, parts] of Object.entries(CATEGORIES)) await out(id, svg(512, 512, compose(parts)), 320);
  for (const [id, s] of Object.entries(STORES)) {
    await out(`${id}_logo`, storeLogo(s), 192);
    await out(`${id}_cover`, storeCover(s, id), 900);
  }
  for (const [id, body] of Object.entries(BANNERS)) await out(id, svg(400, 400, body), 280);
  const files = fs.readdirSync(OUT);
  const kb = files.reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0) / 1024;
  console.log(`wrote ${files.length} images (${kb.toFixed(0)} KB) to ${OUT}`);
})();
