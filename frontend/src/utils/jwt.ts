/** Best-effort display helper: reads the `sub` claim from a JWT payload without verifying it. */
export function decodeJwtSubject(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const payloadPart = parts[1];
  if (!payloadPart) return null;
  try {
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const decoded: unknown = JSON.parse(atob(padded));
    if (typeof decoded !== 'object' || decoded === null) return null;
    const subject = (decoded as { sub?: unknown }).sub;
    return typeof subject === 'string' && subject.length > 0 ? subject : null;
  } catch {
    return null;
  }
}
