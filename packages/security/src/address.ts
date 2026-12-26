import { isIPv4, isIPv6 } from 'node:net';

/**
 * The part of a network address that stands for one connection. A home or phone gets a whole block of IPv6 addresses
 * (/64), so counting each address by itself would limit nobody.
 */
export function connectionOf(address: string): string {
  const inIPv6 = /^::ffff:(\d+(?:\.\d+){3})$/i.exec(address)?.[1];
  if (inIPv6 !== undefined && isIPv4(inIPv6)) return inIPv6;
  if (!isIPv6(address)) return address;
  const [front = '', back] = (address.split('%')[0] ?? '').split('::');
  const [start, end] = [front, back ?? ''].map((part) => (part === '' ? [] : part.split(':')));
  const missing = back === undefined ? 0 : 8 - (start?.length ?? 0) - (end?.length ?? 0);
  const groups = [...(start ?? []), ...Array.from({ length: Math.max(missing, 0) }, () => '0'), ...(end ?? [])];
  return `${groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(':')}::/64`;
}

/**
 * Who sent a request. In a list, the last address was added by the server nearest to the app. Earlier ones can be made
 * up by the sender. Some hosts put the address in a header of their own instead.
 */
export function senderOf(headers: Pick<Headers, 'get'>, header: string): string {
  const address = headers.get(header)?.split(',').at(-1)?.trim();
  return address ? connectionOf(address) : 'direct';
}
