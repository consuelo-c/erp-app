import { formatPhone } from './phone';

export const INVALID_WHATSAPP = 'Escriba el usuario como aparece en WhatsApp, por ejemplo @mayc47.';

const SHAPE = /^(?=.*[A-Za-z])[A-Za-z0-9._]{3,35}$/;
const DOMAIN_ENDING = /\.(com|org|net|edu|gov|html|txt)$/i;

const PREFIX = /^(?:(?:https?:\/\/)?wa\.me\/)?@?/i;

export function normalizeWhatsapp(typed: string): string | null {
	const username = typed.trim().replace(PREFIX, '');
	const isValid =
		SHAPE.test(username) &&
		!username.startsWith('.') &&
		!username.endsWith('.') &&
		!username.includes('..') &&
		!/^www/i.test(username) &&
		!DOMAIN_ENDING.test(username);
	return isValid ? username : null;
}

export function formatWhatsapp(username: string): string {
	return `@${username}`;
}

export function formatNameAndReach(
	name: string,
	phone: string | null,
	username: string | null
): string {
	if (null !== phone) {
		return `${name} · ${formatPhone(phone)}`;
	}
	return null === username ? name : `${name} · ${formatWhatsapp(username)}`;
}

export function whatsappUsernameHref(username: string): string {
	return `https://wa.me/${username}`;
}

export function singleReach(
	phone: string | null,
	username: string | null
): { text: string; href: string } | null {
	if (null !== phone) {
		return { text: formatPhone(phone), href: `https://wa.me/${phone}` };
	}
	return null === username
		? null
		: { text: formatWhatsapp(username), href: whatsappUsernameHref(username) };
}

export function printedContact(
	phone: string | null,
	username: string | null
): { label: string; value: string } {
	if (null === phone && null !== username) {
		return { label: 'WhatsApp', value: formatWhatsapp(username) };
	}
	return { label: 'Teléfono', value: formatPhone(phone) };
}
