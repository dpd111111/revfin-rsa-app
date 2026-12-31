function bytesToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSalt(length = 16): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPasswordWithSalt(
  password: string,
  salt?: string
): Promise<{ hash: string; salt: string }> {
  const effectiveSalt = salt || generateSalt();
  const encoded = new TextEncoder().encode(`${effectiveSalt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return { hash: bytesToHex(digest), salt: effectiveSalt };
}

export async function verifyPasswordHash(
  enteredPassword: string,
  storedHash?: string,
  storedSalt?: string,
  fallbackPlain?: string
): Promise<boolean> {
  if (storedHash && storedSalt) {
    const { hash } = await hashPasswordWithSalt(enteredPassword, storedSalt);
    return hash === storedHash;
  }
  if (fallbackPlain !== undefined) {
    return enteredPassword === fallbackPlain;
  }
  return false;
}
