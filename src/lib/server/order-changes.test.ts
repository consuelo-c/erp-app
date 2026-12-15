import { expect, test } from 'vitest';
import { describeOrderEdit, describeOrderScheduleChanges } from './order-changes';

type Trip = { time: string | null; driver_set?: true };

function orderWith(delivery: Trip, pickup: Trip) {
	return {
		delivery_attributes: { method: 'COMPANY_DELIVERY', address_1: 'Calle 10', ...delivery },
		pickup_attributes: { method: 'COMPANY_PICKUP', address_1: 'Calle 10', ...pickup }
	} as never;
}

const franja = (time: string): Trip => ({ time });
const exact = (time: string): Trip => ({ time, driver_set: true });

test('a Franja changed to an hour reads in words, for the delivery and the pickup', () => {
	const before = orderWith(franja('08:00'), franja('14:00'));
	const after = orderWith(exact('10:30'), exact('16:15'));
	const expected = [
		{ label: 'Hora de entrega', change: 'Por la mañana → 10:30 a.m.' },
		{ label: 'Hora de recogida', change: 'Por la tarde → 4:15 p.m.' }
	];
	expect(describeOrderEdit(before, after)).toEqual(expected);
	expect(describeOrderScheduleChanges(before, after)).toEqual(expected);
});

test('a Franja changed to an exact 8:00 a.m. is listed', () => {
	const before = orderWith(franja('08:00'), franja('14:00'));
	const after = orderWith(exact('08:00'), franja('14:00'));
	const expected = [{ label: 'Hora de entrega', change: 'Por la mañana → 8:00 a.m.' }];
	expect(describeOrderEdit(before, after)).toEqual(expected);
	expect(describeOrderScheduleChanges(before, after)).toEqual(expected);
});

test('a mark gained without changing the hour is not listed', () => {
	const before = orderWith(exact('10:30'), exact('16:15'));
	const after = orderWith(exact('10:30'), exact('16:15'));
	const unmarked = orderWith({ time: '10:30' }, { time: '16:15' });
	expect(describeOrderEdit(unmarked, after)).toEqual([]);
	expect(describeOrderScheduleChanges(unmarked, after)).toEqual([]);
	expect(describeOrderEdit(before, after)).toEqual([]);
});
