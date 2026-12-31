// Questions in the terminal, shared by the account scripts. Passwords are never shown while typing.
import { createInterface } from 'node:readline';

export function prompts() {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const write = rl._writeToOutput;
  const ask = (label, { hidden = false } = {}) =>
    new Promise((resolve) => {
      rl.question(label, (answer) => {
        rl._writeToOutput = write;
        if (hidden) process.stdout.write('\n');
        resolve(answer.trim());
      });
      // Editing redraws the line: show the question again, never what was typed.
      if (hidden) rl._writeToOutput = (s) => s.startsWith(label) && write.call(rl, label);
    });
  /** Asks again until `check` returns a value; it returns null for an answer that can't be used. */
  async function until(label, problem, check, options) {
    for (;;) {
      const value = check(await ask(label, options));
      if (value) return value;
      console.error(`  ${problem}`);
    }
  }
  /** At least 12 characters, typed twice. */
  async function newPassword() {
    for (;;) {
      const password = await until('Password (at least 12 characters, nothing shows while you type): ', 'Too short: use at least 12 characters.', (v) => (v.length >= 12 ? v : null), { hidden: true });
      if ((await ask('Password again: ', { hidden: true })) === password) return password;
      console.error('  The passwords do not match. Type both again.');
    }
  }
  return { until, newPassword, close: () => rl.close() };
}

export const quote = (text) => `'${String(text).replaceAll("'", "''")}'`;
