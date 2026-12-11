import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OrderForm from './OrderForm.svelte';

const options = {
	products: [],
	transporters: [],
	company: { name: 'Consuelo C', address: 'Cra. 1' },
	hasFullClock: false
};
const AFTER = 'Si es el mismo cliente, ábrelo y edítalo en vez de crear otro.';

test("«Nombre» and «Teléfono» are the shared fields, posted in the form's own payload, with no warning yet", () => {
	const body = render(OrderForm, { props: { options, order: null, form: null } }).body;
	expect(body).toMatch(/<input[^>]*id="client-name"[^>]*placeholder="Ej\. Luz Marina Restrepo"/);
	expect(body).toMatch(
		/<input[^>]*id="phone"[^>]*type="tel"[^>]*placeholder="310 442 8890"[^>]*autocomplete="off"/
	);
	expect(body).not.toMatch(/<input[^>]*id="(client-name|phone)"[^>]*name=/);
	expect(body).not.toContain(AFTER);
});
