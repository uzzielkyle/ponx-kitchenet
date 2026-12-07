import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export const validPin = (pin: string) => /^\d{4,6}$/.test(pin);

/** "salt:hash" — salted SHA-256; the PIN only gates role change and restore on the device itself. */
export function hashPin(pin: string, salt: string = bytesToHex(randomBytes(8))): string {
	return `${salt}:${bytesToHex(sha256(utf8ToBytes(`${salt}:${pin}`)))}`;
}

export function checkPin(pin: string, stored: string | null): boolean {
	if (!stored) return false;
	const salt = stored.split(':')[0]!;
	return hashPin(pin, salt) === stored;
}
