import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { BANNER_FIRST, CHECK_FIELDS, FORM_IS_NOVALIDATE, withoutComments } from '#lib/test-html.ts';
import DayPunches from './DayPunches.svelte';

const day = {
	workDate: '2026-07-29',
	isEmployed: true,
	paidPeriod: null,
	punches: { morningIn: '08:00', morningOut: null, afternoonIn: null, afternoonOut: null }
};

function bodyOf(form: object | null): string {
	return withoutComments(render(DayPunches, { props: { day, isToday: true, form } as never }).body);
}

test('the punch forms are novalidate and a refusal shows its banner first, outlining the clock', () => {
	const body = bodyOf({
		message: CHECK_FIELDS,
		errors: { hour: 'Escribe la hora, de 1 a 12' }
	});
	const forms = body.match(/<form[\s\S]*?<\/form>/g) ?? [];
	expect(forms).toHaveLength(2);
	for (const form of forms) {
		expect(form).toMatch(FORM_IS_NOVALIDATE);
		expect(form).toMatch(BANNER_FIRST);
	}
	expect(body).toContain('Escribe la hora, de 1 a 12</p>');
	expect(body).toMatch(/<input[^>]*name="hour"[^>]*aria-invalid="true"/);
});
