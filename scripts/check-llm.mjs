// Sends a few invented messages to the real AI provider and checks its answers. Costs a few rupees at most.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
if (!process.env.ANTHROPIC_API_KEY?.trim()) {
  console.log('Skipped: ANTHROPIC_API_KEY is not set in .env. CareCrew works without it, using its rules.');
  process.exit(0);
}
const { status } = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.live.config.ts', 'llm'], { cwd: root, stdio: 'inherit' });
if (status === 0) console.log(process.env.LLM_PROVIDER === 'anthropic' ? 'The AI provider works and is switched on.' : 'The AI provider works. Set LLM_PROVIDER=anthropic in .env to switch it on.');
process.exit(status ?? 1);
