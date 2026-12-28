const grouped = new Intl.NumberFormat('es-CO', { useGrouping: 'always', maximumFractionDigits: 0 });

function toWholePesos(pesos: number): number {
	const rounded = Math.round(pesos);
	return 0 === rounded ? 0 : rounded;
}

export function formatPesos(pesos: number): string {
	return `$${grouped.format(toWholePesos(pesos))}`;
}

export function formatPesosInput(typed: string): string {
	const digits = typed.replace(/\D/g, '');
	return '' === digits ? '' : formatPesos(Number(digits));
}

export function formatSignedPesos(pesos: number): string {
	return `${pesos < 0 ? '−' : '+'}${formatPesos(Math.abs(pesos))}`;
}

export function formatBalance(pesos: number): string {
	return `${pesos < 0 ? '−' : ''}${formatPesos(Math.abs(pesos))}`;
}

export function formatInteger(value: number): string {
	return grouped.format(value);
}

export function formatListCount(
	total: number,
	nouns: [singular: string, plural: string],
	paging: { page: number; pageCount: number }
): string {
	const count = `${formatInteger(total)} ${1 === total ? nouns[0] : nouns[1]}`;
	return 1 < paging.pageCount ? `${count} · página ${paging.page} de ${paging.pageCount}` : count;
}

export function formatIdNumber(documentId: string): string {
	const [, number, checkDigit] = documentId.match(/^(\d+)(-\d)?$/) ?? [];
	return undefined === number ? documentId : formatInteger(Number(number)) + (checkDigit ?? '');
}

export function formatDecimal(value: number, minFractionDigits: number, maxFractionDigits: number) {
	return new Intl.NumberFormat('es-CO', {
		minimumFractionDigits: minFractionDigits,
		maximumFractionDigits: maxFractionDigits
	}).format(value);
}

export function formatQuantity(value: number): string {
	return formatDecimal(value, 0, 2);
}

export function formatHours(minutes: number): string {
	return `${formatDecimal(minutes / 60, 1, 1)} h`;
}

export function formatReceiptNumber(receiptNumber: number): string {
	return String(receiptNumber).padStart(4, '0');
}

const UP_TO_TWENTY_NINE = [
	'',
	'un',
	'dos',
	'tres',
	'cuatro',
	'cinco',
	'seis',
	'siete',
	'ocho',
	'nueve',
	'diez',
	'once',
	'doce',
	'trece',
	'catorce',
	'quince',
	'dieciséis',
	'diecisiete',
	'dieciocho',
	'diecinueve',
	'veinte',
	'veintiún',
	'veintidós',
	'veintitrés',
	'veinticuatro',
	'veinticinco',
	'veintiséis',
	'veintisiete',
	'veintiocho',
	'veintinueve'
];
const TENS = [
	'',
	'',
	'',
	'treinta',
	'cuarenta',
	'cincuenta',
	'sesenta',
	'setenta',
	'ochenta',
	'noventa'
];
const HUNDREDS = [
	'',
	'ciento',
	'doscientos',
	'trescientos',
	'cuatrocientos',
	'quinientos',
	'seiscientos',
	'setecientos',
	'ochocientos',
	'novecientos'
];

function belowHundredInWords(value: number): string {
	if (value < 30) {
		return UP_TO_TWENTY_NINE[value];
	}
	const tens = TENS[Math.floor(value / 10)];
	const units = value % 10;
	return 0 === units ? tens : `${tens} y ${UP_TO_TWENTY_NINE[units]}`;
}

function belowThousandInWords(value: number): string {
	if (100 === value) {
		return 'cien';
	}
	return [HUNDREDS[Math.floor(value / 100)], belowHundredInWords(value % 100)]
		.filter(Boolean)
		.join(' ');
}

function thousandsInWords(count: number): string {
	if (0 === count) {
		return '';
	}
	return 1 === count ? 'mil' : `${belowThousandInWords(count)} mil`;
}

function millionsInWords(count: number): string {
	if (0 === count) {
		return '';
	}
	return 1 === count ? 'un millón' : `${belowThousandInWords(count)} millones`;
}

export function formatPesosInWords(pesos: number): string {
	const value = Math.abs(pesos);
	const millions = Math.floor(value / 1_000_000);
	const number = [
		millionsInWords(millions),
		thousandsInWords(Math.floor(value / 1000) % 1000),
		belowThousandInWords(value % 1000)
	]
		.filter(Boolean)
		.join(' ');
	const isRoundMillions = 0 < millions && 0 === value % 1_000_000;
	const words = `${number}${isRoundMillions ? ' de' : ''} pesos m/cte`;
	return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

export function fold(text: string): string {
	return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function matchesEveryWord(text: string, query: string): boolean {
	const folded = fold(text);
	return fold(query)
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => folded.includes(word));
}

export function formatPesosInputAt(typed: string, caret: number): { text: string; caret: number } {
	const digitsBefore = typed.slice(0, caret).replace(/\D/g, '').length;
	const text = formatPesosInput(typed);
	let seen = 0;
	let position = 0;
	while (position < text.length && seen < digitsBefore) {
		seen += /\d/.test(text[position]) ? 1 : 0;
		position += 1;
	}
	return { text, caret: position };
}
