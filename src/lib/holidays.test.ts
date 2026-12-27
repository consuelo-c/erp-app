import { expect, test } from 'vitest';
import { checkHolidayDate, correctHoliday, removeHoliday } from './holidays';

const newYear = { date: '2027-01-01', label: 'Año nuevo' };
const labor = { date: '2027-05-01', label: 'Día del trabajo' };
const test1231 = { date: '2026-12-31', label: 'Prueba critica' };

test('removing a holiday by date keeps every other one', () => {
	expect(removeHoliday([newYear, labor, test1231], '2026-12-31')).toEqual([newYear, labor]);
});

test('removing works on a copy of the holiday, not the same object', () => {
	expect(removeHoliday([newYear, labor], newYear.date)).toEqual([labor]);
});

test('correcting a name keeps the date and the other holidays', () => {
	expect(
		correctHoliday([newYear, labor], '2027-05-01', { date: '2027-05-01', label: 'Trabajo' })
	).toEqual([newYear, { date: '2027-05-01', label: 'Trabajo' }]);
});

test('correcting a date moves the holiday and keeps the list sorted', () => {
	expect(
		correctHoliday([newYear, labor], '2027-01-01', { date: '2027-06-01', label: 'Año nuevo' })
	).toEqual([labor, { date: '2027-06-01', label: 'Año nuevo' }]);
});

test('an empty date is refused', () => {
	expect(checkHolidayDate('', [], { firstOpenDate: null })).toBe('Escoge la fecha del festivo.');
});

test('a date inside a paid payroll is refused', () => {
	expect(checkHolidayDate('2026-12-31', [], { firstOpenDate: '2027-01-01' })).toBe(
		'El jue 31 dic 2026 está en una nómina pagada.'
	);
	expect(checkHolidayDate('2027-01-01', [], { firstOpenDate: '2027-01-01' })).toBeUndefined();
});

test('a date already in the list is refused, naming that holiday', () => {
	expect(checkHolidayDate('2027-05-01', [newYear, labor], { firstOpenDate: null })).toMatch(
		/^Esta fecha ya está en la lista: .* · Día del trabajo\.$/
	);
});

test('a correction is not a repeat of the holiday it corrects', () => {
	expect(
		checkHolidayDate('2027-05-01', [newYear, labor], {
			firstOpenDate: null,
			correctingDate: '2027-05-01'
		})
	).toBeUndefined();
});

test('a correction to another holiday date is still a repeat', () => {
	expect(
		checkHolidayDate('2027-01-01', [newYear, labor], {
			firstOpenDate: null,
			correctingDate: '2027-05-01'
		})
	).toMatch(/Año nuevo/);
});
