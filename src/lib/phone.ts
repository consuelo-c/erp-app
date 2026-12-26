const COLOMBIA = '57';

function normalizeInternational(digits: string): string | null {
	if (digits.startsWith(COLOMBIA)) {
		return 12 === digits.length ? digits : null;
	}
	return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

function normalizeColombian(digits: string): string | null {
	if (10 === digits.length) {
		return `${COLOMBIA}${digits}`;
	}
	return 12 === digits.length && digits.startsWith(COLOMBIA) ? digits : null;
}

export function normalizePhone(typed: string): string | null {
	const digits = typed.replace(/\D/g, '');
	return typed.trim().startsWith('+') ? normalizeInternational(digits) : normalizeColombian(digits);
}

export function formatPhone(phone: string | null): string {
	if (null === phone) {
		return '';
	}
	if (!phone.startsWith(COLOMBIA)) {
		return `+${phone}`;
	}
	return `${phone.slice(2, 5)} ${phone.slice(5, 8)} ${phone.slice(8)}`;
}

export function telHref(phone: string): string {
	return `tel:+${phone}`;
}
