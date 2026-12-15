import { expect, test } from 'vitest';
import { FRANJA_LABELS, franjaOfTime, franjaTime, readTripTime, readTripTimeKind } from './franja';

test('Mañana saves 08:00 and Tarde 14:00', () => {
	expect(franjaTime('MORNING')).toBe('08:00');
	expect(franjaTime('AFTERNOON')).toBe('14:00');
});

test('a time is a Franja only when it is exactly 08:00 or 14:00', () => {
	expect(franjaOfTime('08:00')).toBe('MORNING');
	expect(franjaOfTime('14:00')).toBe('AFTERNOON');
	expect(franjaOfTime('09:00')).toBeNull();
	expect(franjaOfTime(null)).toBeNull();
});

test('an unmarked 08:00 or 14:00 reads as its Franja, to highlight', () => {
	expect(readTripTime({ time: '08:00' })).toEqual({ text: 'Por la mañana', isFranja: true });
	expect(readTripTime({ time: '14:00', driver_set: undefined })).toEqual({
		text: 'Por la tarde',
		isFranja: true
	});
});

test('a marked trip reads its exact time, even at 08:00 or 14:00', () => {
	expect(readTripTime({ time: '10:30', driver_set: true })).toEqual({
		text: '10:30 a.m.',
		isFranja: false
	});
	expect(readTripTime({ time: '14:00', driver_set: true })).toEqual({
		text: '2:00 p.m.',
		isFranja: false
	});
});

test('any other time reads its clock and none reads Sin hora', () => {
	expect(readTripTime({ time: '09:00' })).toEqual({ text: '9:00 a.m.', isFranja: false });
	expect(readTripTime({ time: null })).toEqual({ text: 'Sin hora', isFranja: false });
});

test('the Franja labels read «Por la mañana» and «Por la tarde», never a bare «Mañana»', () => {
	expect(FRANJA_LABELS).toEqual({ MORNING: 'Por la mañana', AFTERNOON: 'Por la tarde' });
});

test('a trip time is a Franja, an exact time or none', () => {
	expect(readTripTimeKind({ time: '08:00' })).toBe('FRANJA');
	expect(readTripTimeKind({ time: '14:00', driver_set: undefined })).toBe('FRANJA');
	expect(readTripTimeKind({ time: '08:00', driver_set: true })).toBe('EXACT');
	expect(readTripTimeKind({ time: '14:00', driver_set: true })).toBe('EXACT');
	expect(readTripTimeKind({ time: '09:00' })).toBe('EXACT');
	expect(readTripTimeKind({ time: '09:00', driver_set: true })).toBe('EXACT');
	expect(readTripTimeKind({ time: null })).toBe('NONE');
});
