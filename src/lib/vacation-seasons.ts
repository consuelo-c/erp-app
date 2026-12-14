import { addDays, getDayOfWeek } from './datetime';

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
