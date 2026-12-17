// Starts the real API (supabase/functions/api on an in-process Postgres) for `npm run test:backend`.
const { spawn } = require('child_process');
const path = require('path');

module.exports = async () => {
  const server = spawn(process.execPath, [path.resolve(__dirname, '../../supabase/dev/server.mjs'), '--test'], { env: { ...process.env, PORT: '54331' }, stdio: ['ignore', 'pipe', 'inherit'] });
  global.__API_SERVER__ = server;
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('Apna Mart API') && resolve());
    server.on('exit', (code) => reject(new Error(`The API stopped (${code}). Run "npm install" in supabase/ first.`)));
  });
};
