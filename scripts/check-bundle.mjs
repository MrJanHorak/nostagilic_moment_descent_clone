// Fails when built code uses a name that nothing defines. The minifier once turned
// `move(hands, now = performance?.now?.() ?? Date.now())` into code that read an
// undeclared variable: fine in development and in every source check, a crash in production.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import globals from 'globals';

const folder = new URL('../dist/assets/', import.meta.url);
const files = (await readdir(folder)).filter(file => file.endsWith('.js'));
const linter = new Linter();
const problems = [];
for (const file of files) {
  const messages = linter.verify(await readFile(new URL(file, folder), 'utf8'), {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser, __THREE_DEVTOOLS__: 'readonly' } },
    linterOptions: { reportUnusedDisableDirectives: 'off' }, rules: { 'no-undef': 'error' },
  }, { allowInlineConfig: false });
  for (const { message, line, column } of messages) problems.push(`${file}:${line}:${column} ${message}`);
}
if (!files.length) problems.push(`Nothing built in ${fileURLToPath(folder)}`);
if (problems.length) { console.error(`Broken build:\n${problems.join('\n')}`); process.exitCode = 1; }
else console.log(`Bundle check passed: ${files.length} files.`);
