import { formatClockTime } from './datetime';

export const FRANJAS = ['MORNING', 'AFTERNOON'] as const;

export type Franja = (typeof FRANJAS)[number];

export const FRANJA_LABELS: Record<Franja, string> = {
	MORNING: 'Por la mañana',
	AFTERNOON: 'Por la tarde'
};

const FRANJA_TIMES: Record<Franja, string> = { MORNING: '08:00', AFTERNOON: '14:00' };

export function franjaTime(franja: Franja): string {
	return FRANJA_TIMES[franja];
}

export function franjaOfTime(time: string | null): Franja | null {
	return FRANJAS.find((franja) => FRANJA_TIMES[franja] === time) ?? null;
}

export type TripTime = { time: string | null; driver_set?: boolean | undefined };

export type TripTimeKind = 'FRANJA' | 'EXACT' | 'NONE';

export function readTripTimeKind(trip: TripTime): TripTimeKind {
	if (null === trip.time) {
		return 'NONE';
	}
	return true !== trip.driver_set && null !== franjaOfTime(trip.time) ? 'FRANJA' : 'EXACT';
}

export function readTripTime(trip: TripTime): { text: string; isFranja: boolean } {
	if (null === trip.time) {
		return { text: 'Sin hora', isFranja: false };
	}
	const franja = true === trip.driver_set ? null : franjaOfTime(trip.time);
	return null === franja
		? { text: formatClockTime(trip.time), isFranja: false }
		: { text: FRANJA_LABELS[franja], isFranja: true };
}
