export const TRANSPORTER = 'TRANSPORTER';

export const BANNED = 'BANNED';

export const EMPLOYEE_FILTER = 'EMPLOYEE';

export type ContactLabel = { key: string; name: string };

const collator = new Intl.Collator('es', { sensitivity: 'base' });

export function sortByName(labels: ContactLabel[]): ContactLabel[] {
	return labels.toSorted((first, second) => collator.compare(first.name, second.name));
}

export function makeLabelKey(name: string, labels: ContactLabel[]): string {
	const base =
		name
			.normalize('NFD')
			.replace(/\p{M}/gu, '')
			.toUpperCase()
			.replace(/[^A-Z0-9]+/g, '_')
			.replace(/^_|_$/g, '') || 'ETIQUETA';
	const taken = new Set([EMPLOYEE_FILTER, ...labels.map(({ key }) => key)]);
	let key = base;
	for (let suffix = 2; taken.has(key); suffix++) {
		key = `${base}_${suffix}`;
	}
	return key;
}

export function labelNames(keys: string[], labels: ContactLabel[]): string[] {
	return labels.filter(({ key }) => keys.includes(key)).map(({ name }) => name);
}

export type ContactBadge = { text: string; tone?: 'error' | 'info' };

const MAX_BADGES = 3;

export function contactBadges(
	contact: { labels: string[]; isEmployee: boolean },
	labels: ContactLabel[]
): { badges: ContactBadge[]; more: number } {
	const named = labels.filter(({ key }) => contact.labels.includes(key));
	const banned = named.filter(({ key }) => BANNED === key);
	const all: ContactBadge[] = [
		...banned.map(({ name }) => ({ text: name, tone: 'error' as const })),
		...(contact.isEmployee ? [{ text: 'Empleado', tone: 'info' as const }] : []),
		...named.filter(({ key }) => BANNED !== key).map(({ name }) => ({ text: name }))
	];
	return { badges: all.slice(0, MAX_BADGES), more: Math.max(0, all.length - MAX_BADGES) };
}

export function noMatchText(search: string, filter: ContactLabel | undefined): string {
	if (EMPLOYEE_FILTER === filter?.key) {
		return '' === search
			? 'Aún no hay ningún empleado.'
			: `Nadie coincide con «${search}» entre los empleados.`;
	}
	if (undefined === filter) {
		return `Nadie coincide con «${search}».`;
	}
	return '' === search
		? `Ningún contacto tiene la etiqueta ${filter.name}.`
		: `Nadie coincide con «${search}» con la etiqueta ${filter.name}.`;
}

export function contactCountText(count: number): string {
	if (0 === count) {
		return 'Ningún contacto';
	}
	return 1 === count ? '1 contacto' : `${count} contactos`;
}

export function deleteLabelText(name: string, contactCount: number): string {
	return 0 === contactCount
		? ''
		: `${name} está en ${contactCountText(contactCount)}; se quita de todos.`;
}
