// Every check before a change goes out: types, lint and tests side by side, then the build. "--browser" adds the browser
// tests, which use that build. Shows the full output only of what failed.
import { spawn } from 'node:child_process';
import { pnpmCommand, root } from './tools.mjs';

function run(task) {
  const start = Date.now();
  const { command, args, shell } = pnpmCommand(['run', task]);
  return new Promise((resolve) => {
    const program = spawn(command, args, { cwd: root, shell, env: { ...process.env, TURBO_TELEMETRY_DISABLED: '1', NEXT_TELEMETRY_DISABLED: '1' } });
    let output = '';
    for (const stream of [program.stdout, program.stderr]) stream.setEncoding('utf8').on('data', (text) => (output += text));
    program.on('error', (error) => (output += error.message));
    program.on('close', (code) => {
      const seconds = Math.round((Date.now() - start) / 1000);
      if (code === 0) console.log(`  ok    ${task} (${seconds} s)`);
      else console.log(`\n${output.trimEnd()}\n\n  FAILED  ${task} (${seconds} s)`);
      resolve(code === 0);
    });
  });
}

console.log('Checking types, lint and tests, and then the build. This takes a few minutes.');
let isGood = (await Promise.all(['typecheck', 'lint', 'test'].map(run))).every(Boolean);
isGood = (await run('build')) && isGood;
if (process.argv.includes('--browser')) isGood = isGood && (await run('test:e2e'));
console.log(isGood ? '\nEverything passed.' : '\nSomething failed. See above.');
process.exit(isGood ? 0 : 1);
