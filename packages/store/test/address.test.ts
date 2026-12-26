import { describe, expect, it } from 'vitest';
import { addressOf } from '../src/postgres/connect';

describe('the address of the database', () => {
  it('always encrypts and checks the server, whatever the address asks for', () => {
    for (const mode of ['', '?sslmode=disable', '?sslmode=no-verify', '?ssl=false', '?sslmode=require&uselibpqcompat=true']) {
      const { connectionString, ssl } = addressOf(`postgres://me:p%40ss@db.example.com:25060/care${mode}`, 'CERTIFICATE');
      expect(ssl).toEqual({ rejectUnauthorized: true, ca: 'CERTIFICATE' });
      expect(connectionString).toBe('postgres://me:p%40ss@db.example.com:25060/care');
    }
    expect(addressOf('postgres://me@10.1.2.3/care?application_name=x').connectionString).toBe('postgres://me@10.1.2.3/care?application_name=x');
    expect(addressOf('postgres://me@10.1.2.3/care').ssl).toEqual({ rejectUnauthorized: true });
  });

  it('leaves a database on this computer or in the same Docker network alone', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]', 'db']) expect(addressOf(`postgres://me@${host}:5432/care`)).toEqual({ connectionString: `postgres://me@${host}:5432/care` });
  });
});
