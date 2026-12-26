import { describe, expect, it } from 'vitest';
import { connectionOf, senderOf } from '../src/index';

describe('network addresses', () => {
  it('counts one IPv6 connection as one sender', () => {
    expect(connectionOf('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(connectionOf('2001:0db8:0001:0002:ffff:0:0:9')).toBe('2001:db8:1:2::/64');
    expect(connectionOf('2001:db8::5')).toBe('2001:db8:0:0::/64');
    expect(connectionOf('2001:db8:1:3::1')).not.toBe(connectionOf('2001:db8:1:2::1'));
    expect(connectionOf('::1')).toBe('0:0:0:0::/64');
  });

  it('leaves IPv4 as it is', () => {
    expect(connectionOf('203.0.113.7')).toBe('203.0.113.7');
    expect(connectionOf('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('trusts only the address that the nearest server added', () => {
    expect(senderOf(new Headers({ 'x-forwarded-for': '198.51.100.1, 203.0.113.7' }), 'x-forwarded-for')).toBe('203.0.113.7');
    expect(senderOf(new Headers({ 'x-forwarded-for': '10.0.0.1', 'do-connecting-ip': '203.0.113.9' }), 'do-connecting-ip')).toBe('203.0.113.9');
    expect(senderOf(new Headers(), 'x-forwarded-for')).toBe('direct');
  });
});
