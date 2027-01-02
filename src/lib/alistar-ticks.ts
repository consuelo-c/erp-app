// What the warehouse has ready in Alistar. Pure rules: no DOM, no storage.
// A tick is `<date or "total">|<product key>|<qty>`, so it belongs to the quantity it was given for.

export type TickReport = {
	totals: { key: string; qty: number }[];
	days: { date: string; products: { key: string; qty: number }[] }[];
};

type Ticks = ReadonlySet<string>;

const TOTAL = 'total';

const tickId = (scope: string, key: string, qty: number): string => `${scope}|${key}|${qty}`;

function dayLines(report: TickReport, key: string): string[] {
	return report.days.flatMap((day) =>
		day.products
			.filter((product) => key === product.key)
			.map((product) => tickId(day.date, key, product.qty))
	);
}

/** Drops the ticks of lines that are gone or whose quantity changed. */
export function keepCurrentTicks(ticks: Ticks, report: TickReport): Set<string> {
	const current = new Set([
		...report.totals.map((total) => tickId(TOTAL, total.key, total.qty)),
		...report.days.flatMap((day) =>
			day.products.map((product) => tickId(day.date, product.key, product.qty))
		)
	]);
	return new Set([...ticks].filter((id) => current.has(id)));
}

export function isDayTicked(
	ticks: Ticks,
	date: string,
	line: { key: string; qty: number }
): boolean {
	return ticks.has(tickId(date, line.key, line.qty));
}

export function isTotalTicked(ticks: Ticks, report: TickReport, key: string): boolean {
	const total = report.totals.find((line) => key === line.key);
	if (undefined === total) {
		return false;
	}
	const lines = dayLines(report, key);
	return (
		ticks.has(tickId(TOTAL, key, total.qty)) ||
		(0 < lines.length && lines.every((line) => ticks.has(line)))
	);
}

export function toggleTotal(ticks: Ticks, report: TickReport, key: string): Set<string> {
	const next = keepCurrentTicks(ticks, report);
	const total = report.totals.find((line) => key === line.key);
	if (undefined === total) {
		return next;
	}
	const ids = [tickId(TOTAL, key, total.qty), ...dayLines(report, key)];
	const wasTicked = isTotalTicked(next, report, key);
	for (const id of ids) {
		if (wasTicked) {
			next.delete(id);
		} else {
			next.add(id);
		}
	}
	return next;
}

export function toggleDay(
	ticks: Ticks,
	report: TickReport,
	{ date, key }: { date: string; key: string }
): Set<string> {
	const next = keepCurrentTicks(ticks, report);
	const line = report.days
		.find((day) => date === day.date)
		?.products.find((product) => key === product.key);
	const total = report.totals.find((item) => key === item.key);
	if (undefined === line || undefined === total) {
		return next;
	}
	const id = tickId(date, key, line.qty);
	if (next.has(id)) {
		next.delete(id);
	} else {
		next.add(id);
	}
	next.delete(tickId(TOTAL, key, total.qty));
	return next;
}

export type Progress = { done: number; all: number };

export function totalsProgress(ticks: Ticks, report: TickReport): Progress {
	return {
		done: report.totals.filter((total) => isTotalTicked(ticks, report, total.key)).length,
		all: report.totals.length
	};
}

export function dayProgress(ticks: Ticks, report: TickReport): Progress {
	const lines = report.days.flatMap((day) =>
		day.products.map((product) => isDayTicked(ticks, day.date, product))
	);
	return { done: lines.filter(Boolean).length, all: lines.length };
}
