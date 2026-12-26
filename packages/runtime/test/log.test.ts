import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logError, NotReadyError } from '../src/index';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const lines = () => vi.mocked(console.error).mock.calls.map(([line]) => JSON.parse(line as string) as Record<string, unknown>);

describe('the error log', () => {
  it('says where an error happened, but never repeats its text', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logError(new TypeError('Ravi Demo +911000900001 has chest pain'));
    logError('chest pain');
    expect(JSON.stringify(lines())).not.toMatch(/Ravi|1000900001|chest/);
    expect(lines()).toMatchObject([{ level: 'error', type: 'TypeError', place: expect.stringContaining('packages/runtime/test/log.test.ts') as string }, { type: 'unknown' }]);
  });

  it('keeps the text that tells the operator what to do', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logError(new NotReadyError('Run "pnpm clinic:create"'));
    expect(lines()).toMatchObject([{ problem: 'Run "pnpm clinic:create"' }]);
  });

  it('tells the team chat once about the same error', async () => {
    const notes: Record<string, unknown>[] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (part: Buffer) => (body += part.toString()));
      request.on('end', () => {
        notes.push(JSON.parse(body) as Record<string, unknown>);
        response.end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('ERROR_WEBHOOK_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (let index = 0; index < 3; index++) logError(new RangeError('secret text'), { where: '/bills' });
    await vi.waitFor(() => expect(notes).toHaveLength(1));
    expect(notes[0]).toMatchObject({ type: 'RangeError', where: '/bills', text: expect.stringContaining('RangeError at') as string });
    expect(JSON.stringify(notes)).not.toContain('secret');
    server.close();
  });
});
