import { formatDayAndMonth } from './datetime';

export type CountLine = { name: string; date: string; sequence: number };

export function countLineWarning(
	line: CountLine | null,
	date: string,
	recordedSequence: number | null = null
): string | null {
	if (null === line || '' === date) {
		return null;
	}
	const isBefore =
		date < line.date ||
		(date === line.date && null !== recordedSequence && recordedSequence < line.sequence);
	return isBefore
		? `Es anterior al último cuadre de ${line.name} (${formatDayAndMonth(line.date)}): no entra en su efectivo por entregar.`
		: null;
}
