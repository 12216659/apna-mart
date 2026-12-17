// Runs the Supabase CLI against the hosted project. Needs `npx supabase login` once on this computer.
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PROJECT = process.env.SUPABASE_PROJECT_REF || 'lsszglgzwmuvapqubzhs';
export const API_URL = `https://${PROJECT}.supabase.co/functions/v1/api/v1`;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** `args` are fixed strings from these scripts (never user input), because Windows needs a shell to start npx. */
export function cli(...args) {
  const res = spawnSync(`npx --yes supabase@3 ${args.join(' ')} ${args[0] === 'link' ? `--project-ref=${PROJECT}` : `--remote=${PROJECT}`} --yes`, { cwd: ROOT, shell: true, stdio: 'inherit' });
  if (res.status !== 0) {
    console.error('\nThe Supabase command failed. If it asked for an access token, run `npx supabase login` first;\nif it says you lack privileges, you are signed in to another Supabase account.');
    process.exit(1);
  }
}

/** Runs SQL through a temporary file that is deleted again at once. */
export function runSql(sql) {
  const name = `supabase/.temp-${process.pid}.local.sql`;
  writeFileSync(new URL(`../../${name}`, import.meta.url), sql, { mode: 0o600 });
  try {
    cli('db', 'query', '-f', name);
  } finally {
    rmSync(new URL(`../../${name}`, import.meta.url), { force: true });
  }
}
