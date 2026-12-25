import bcrypt from 'bcryptjs';
import { env } from '../config/env.ts';

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.bcryptCost);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

let dummyHash: Promise<string> | undefined;

/**
 * Compares against a throwaway hash so a login for an unknown email takes
 * about as long as one for a known email.
 */
export async function burnPasswordCheck(plain: string): Promise<void> {
  dummyHash ??= bcrypt.hash('dummy-password-for-timing', env.bcryptCost);
  await bcrypt.compare(plain, await dummyHash);
}
