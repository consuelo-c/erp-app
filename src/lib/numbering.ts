export function readNextNumber(typed: string, last: number): number | null {
	const digits = typed.trim();
	const number = Number(digits);
	const isWholeNumber = /^\d+$/.test(digits) && Number.isSafeInteger(number);
	return isWholeNumber && number > last ? number : null;
}
