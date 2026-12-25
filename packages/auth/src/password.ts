import { MAX_PASSWORD, MIN_PASSWORD } from './limits';

/** Parts of the passwords that attackers try first. */
const COMMON = ['password', 'qwerty', 'abc123', '123456', 'iloveyou', 'welcome', 'admin', 'letmein', 'carecrew', 'clinic', 'doctor', 'hospital', 'india'];

export type PasswordProblem = 'password_short' | 'password_common';

/** Length matters most. A password is also refused if little is left after its easy parts are taken out. */
export function checkPassword(password: string, about: readonly string[] = []): PasswordProblem | undefined {
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) return 'password_short';
  const personal = about.flatMap((text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter((part) => part.length > 2);
  let left = password.toLowerCase();
  for (const part of [...personal, ...COMMON]) left = left.replaceAll(part, '');
  left = left.replace(/(.)\1+/gu, '$1').replace(/0?123(4(5(6(7(89?)?)?)?)?)?0?/g, '');
  return new Set(left).size < 5 ? 'password_common' : undefined;
}
