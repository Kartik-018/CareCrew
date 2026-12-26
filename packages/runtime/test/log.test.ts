import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logError, NotReadyError } from '../src/index';
import { printErrorsShort } from '../src/log';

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

  it('shortens errors that other packages print, with the values of a failed query', () => {
    const [error, warn] = [console.error, console.warn];
    const print = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = new Error('Failed query: insert into patients\nparams: Ravi Demo,+911000900001', { cause: Object.assign(new Error('Key (phone)=(+911000900001) already exists'), { code: '23505' }) });
    printErrorsShort();
    console.error('⨯', failed);
    console.warn(failed);
    console.error('Ready');
    [console.error, console.warn] = [error, warn];
    const printed = print.mock.calls.map(([line]) => line as string);
    expect(printed.join()).not.toMatch(/Ravi|1000900001/);
    expect(printed).toEqual([expect.stringContaining('"code":"23505"'), expect.stringContaining('"code":"23505"'), 'Ready']);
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
