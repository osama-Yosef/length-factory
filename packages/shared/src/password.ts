/**
 * Password strength, shared by the website's strength meter and `registerCustomer`
 * (the server is the one that decides). Breach checks (HIBP) happen on the server only.
 */

/** Passwords that pass the length rule but are guessed first by every attacker. */
const COMMON = new Set([
  'password', 'password1', 'password123', 'passw0rd', '12345678', '123456789', '1234567890',
  '87654321', '11111111', '00000000', '12341234', 'qwertyuiop', 'qwerty123', 'asdfghjkl',
  'iloveyou', 'admin123', 'welcome1', 'letmein1', 'abc12345', 'abcd1234', '1q2w3e4r',
  'zaq12wsx', 'football', 'baseball', 'sunshine', 'princess', 'whatever', 'trustno1',
  'egypt123', 'cairo123', 'misr1234',
]);

export interface PasswordContext {
  email?: string;
  name?: string;
  phone?: string;
}

function classes(pw: string): number {
  return [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
}

/** Parts of the user's own details that must not appear in the password. */
function personalParts(ctx: PasswordContext): string[] {
  const parts = [ctx.email?.split('@')[0], ctx.phone, ...(ctx.name?.split(/\s+/) ?? [])];
  return parts.filter((p): p is string => !!p && p.length >= 4).map((p) => p.toLowerCase());
}

/** true when the password must be refused with WEAK_PASSWORD. */
export function isWeakPassword(pw: string, ctx: PasswordContext = {}): boolean {
  if (pw.length < 8) return true;
  const lower = pw.toLowerCase();
  if (COMMON.has(lower)) return true;
  if (new Set(lower).size < 5) return true;
  if (classes(pw) < 2 && pw.length < 12) return true;
  return personalParts(ctx).some((p) => lower.includes(p));
}

/** 0 (very weak) … 4 (strong), for the strength meter. Weak passwords are never above 1. */
export function passwordScore(pw: string, ctx: PasswordContext = {}): 0 | 1 | 2 | 3 | 4 {
  if (!pw) return 0;
  if (isWeakPassword(pw, ctx)) return pw.length >= 8 ? 1 : 0;
  let score = 2;
  if (pw.length >= 12) score++;
  if (classes(pw) >= 3) score++;
  return Math.min(score, 4) as 2 | 3 | 4;
}
