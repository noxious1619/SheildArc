import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const PIN_RE = /^\d{4}$/;
const KEY_LEN = 32;

export interface PinHash { salt: string; hash: string }

/** scrypt with a random 16-byte salt (Task 1.4's scheme). The PIN itself is never stored. */
export function hashPin(pin: string, salt: string = randomBytes(16).toString('hex')): PinHash {
  if (!PIN_RE.test(pin)) throw new Error('PIN must be exactly 4 digits');
  return { salt, hash: scryptSync(pin, salt, KEY_LEN).toString('hex') };
}

/** Constant-time compare, so a wrong PIN leaks nothing through timing. */
export function verifyPin(pin: string, stored: PinHash): boolean {
  if (!PIN_RE.test(pin)) return false;
  const a = Buffer.from(hashPin(pin, stored.salt).hash, 'hex');
  const b = Buffer.from(stored.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
