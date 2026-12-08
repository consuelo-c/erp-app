import { z } from 'zod';

const TOKEN_BYTES = 8;
const TOKEN_LENGTH = 13;

export function createPublicToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(TOKEN_BYTES));
	const value = bytes.reduce((total, byte) => (total << 8n) | BigInt(byte), 0n);
	return value.toString(36).padStart(TOKEN_LENGTH, '0');
}

export const publicTokenSchema = z.string().regex(new RegExp(`^[0-9a-z]{${TOKEN_LENGTH}}$`));
