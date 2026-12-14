import { addDays, formatShortDay, getDayOfWeek } from './datetime';

export type VacationSeason = { from: string; to: string };

const MONDAY = 1;

export function findVacationSeason(
	date: string,
	seasons: readonly VacationSeason[]
): VacationSeason | null {
	return seasons.find((season) => season.from <= date && date <= season.to) ?? null;
}

function thirdMonday(year: number): string {
	const first = `${year}-01-01`;
	const untilMonday = (MONDAY - getDayOfWeek(first) + 7) % 7;
	return addDays(first, untilMonday + 14);
}

function seasonStartingIn(year: number): VacationSeason {
	return { from: `${year}-12-23`, to: thirdMonday(year + 1) };
}

export function nextVacationSeason(
	seasons: readonly VacationSeason[],
	today: string
): VacationSeason {
	const last = seasons.reduce<VacationSeason | null>(
		(latest, season) => (null === latest || season.from > latest.from ? season : latest),
		null
	);
	if (null !== last && last.to >= today) {
		return seasonStartingIn(Number(last.from.slice(0, 4)) + 1);
	}
	const year = Number(today.slice(0, 4));
	return seasonStartingIn(today <= `${year}-12-23` ? year : year + 1);
}

export type SeasonCheck = { kind: 'REFUSAL' | 'NOTICE'; message: string };

function refusalFor(document: 'ORDER' | 'QUOTE', range: string): string {
	return 'ORDER' === document
		? `No se toman pedidos en temporada de vacaciones (${range}). Pide a un gerente que lo cree.`
		: `No se toman cotizaciones en temporada de vacaciones (${range}). Pide a un gerente que la cree.`;
}

export function eventDateSeasonCheck(input: {
	eventDate: string;
	loadedEventDate: string;
	seasons: readonly VacationSeason[];
	canBook: boolean;
	document: 'ORDER' | 'QUOTE';
}): SeasonCheck | null {
	const season = '' === input.eventDate ? null : findVacationSeason(input.eventDate, input.seasons);
	if (null === season) {
		return null;
	}
	const range = `${formatShortDay(season.from)} – ${formatShortDay(season.to)}`;
	if (input.canBook) {
		return { kind: 'NOTICE', message: `Esta fecha está en temporada de vacaciones (${range}).` };
	}
	if (input.eventDate === input.loadedEventDate) {
		return null;
	}
	return { kind: 'REFUSAL', message: refusalFor(input.document, range) };
}

export function tripSeasonWarnings(
	trips: { deliveryDate: string; pickupDate: string },
	seasons: readonly VacationSeason[]
): string[] {
	const labelled = [
		['La entrega', trips.deliveryDate],
		['La recogida', trips.pickupDate]
	];
	return labelled
		.filter(([, date]) => '' !== date && null !== findVacationSeason(date, seasons))
		.map(([label, date]) => `⚠ ${label}, ${formatShortDay(date)}, es en temporada de vacaciones.`);
}
