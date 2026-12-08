import { z } from 'zod';

export const TRANSPORTER = 'TRANSPORTER';

export const BANNED = 'BANNED';

export const EMPLOYEE_FILTER = 'EMPLOYEE';

export type ContactLabel = { key: string; name: string };

const collator = new Intl.Collator('es', { sensitivity: 'base' });

const isSortedByName = (labels: ContactLabel[]) =>
	labels.every((label, i) => 0 === i || collator.compare(labels[i - 1].name, label.name) <= 0);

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

const hasDuplicates = (values: string[]) => new Set(values).size !== values.length;

export const contactLabelsSchema = z
	.array(z.strictObject({ key: z.string().min(1), name: z.string().trim().min(1) }))
	.refine((labels) => !hasDuplicates(labels.map(({ key }) => key)), 'Keys must be unique')
	.refine(
		(labels) => !hasDuplicates(labels.map(({ name }) => name.toLocaleLowerCase('es'))),
		'Ya existe una etiqueta con ese nombre'
	)
	.refine(isSortedByName, 'Labels must be sorted by name')
	.refine(
		(labels) => [TRANSPORTER, BANNED].every((key) => labels.some((label) => key === label.key)),
		'TRANSPORTER and BANNED are built in'
	)
	.refine((labels) => labels.every(({ key }) => EMPLOYEE_FILTER !== key), 'EMPLOYEE is taken');

export const labelKeysSchema = z
	.array(z.string().min(1))
	.refine((keys) => !hasDuplicates(keys), 'Una etiqueta no se repite');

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
