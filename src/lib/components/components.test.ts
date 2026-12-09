import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ActionMenu from './ActionMenu.svelte';
import Button from './Button.svelte';
import Choice from './Choice.svelte';
import Field from './Field.svelte';
import ListSearchForm from './ListSearchForm.svelte';
import { withoutComments } from '$lib/test-html';
import Modal from './Modal.svelte';
import SearchButton from './SearchButton.svelte';
import SearchInput from './SearchInput.svelte';

const text = (html: string) => createRawSnippet(() => ({ render: () => html }));

test('Field ties its label to the control id', () => {
	const { body } = render(Field, {
		props: { label: 'Usuario', id: 'username', children: text('<input id="username" />') }
	});
	expect(body).toContain('for="username"');
});

test('Button renders a link when given href, a button otherwise', () => {
	const label = text('<span>Entrar</span>');
	const link = render(Button, { props: { href: '/login', children: label } });
	const button = render(Button, { props: { children: label } });
	expect(link.body).toMatch(/<a [^>]*href="\/login"/);
	expect(link.body).not.toContain('<button');
	expect(button.body).toContain('<button');
	expect(button.body).not.toContain('<a ');
});

test('Modal is a native dialog labelled by its title', () => {
	const { body } = render(Modal, {
		props: { title: 'Cerrar sesión', body: 'Vuelves a entrar.', actions: text('<span></span>') }
	});
	const titleId = body.match(/<h2[^>]*id="([^"]+)"/)?.[1];
	expect(body).toContain('<dialog');
	expect(body).toContain(`aria-labelledby="${titleId}"`);
});

test('Choice wraps its options by layout, except none', () => {
	const chips = text('<label class="chip"></label>');
	const grid = render(Choice, { props: { legend: 'Método', hint: 'Pista', children: chips } });
	const free = render(Choice, {
		props: { 'aria-label': 'Cliente', layout: 'none', children: chips }
	});
	expect(grid.body).toContain('Método</legend>');
	expect(grid.body).toMatch(/class="choice__options[^"]*"><label/);
	expect(grid.body).toContain('Pista</p>');
	expect(free.body).toMatch(/<fieldset[^>]*aria-label="Cliente"/);
	expect(free.body).not.toContain('<legend');
	expect(free.body).not.toContain('choice__options');
});

test('SearchInput shows a «Limpiar» ✕ button inside the field only while it has text', () => {
	const bodyOf = (value: string) =>
		withoutComments(render(SearchInput, { props: { id: 'buscar', value } }).body);
	const typed = bodyOf('Restrepo');
	const empty = bodyOf('');
	expect(typed).toMatch(/<input[^>]*type="search"/);
	expect(typed).toMatch(/<button[^>]*type="button"[^>]*aria-label="Limpiar"/);
	expect(typed).toContain('href="/icons.svg#close"');
	expect(empty).toMatch(/<input[^>]*type="search"/);
	expect(empty).not.toContain('Limpiar');
});

test('SearchButton reads «Buscar» with a magnifying glass, marked applied with its count', () => {
	const bodyOf = (props: { appliedCount: number; isExpanded?: boolean }) =>
		withoutComments(render(SearchButton, { props }).body);
	const plain = bodyOf({ appliedCount: 0 });
	const applied = bodyOf({ appliedCount: 2 });
	const shown = bodyOf({ appliedCount: 0, isExpanded: true });
	expect(plain).toMatch(/<button[^>]*type="button"/);
	expect(plain).toContain('href="/icons.svg#search"');
	expect(plain).toMatch(/>\s*Buscar\s*<\/button>/);
	expect(plain).not.toContain('search-button--applied');
	expect(plain).not.toContain('aria-expanded');
	expect(applied).toContain('search-button--applied');
	expect(applied).toMatch(/Buscar \(2\)\s*<\/button>/);
	expect(shown).toContain('aria-expanded="true"');
	expect(shown).toMatch(/Ocultar búsqueda\s*<\/button>/);
});

test('ActionMenu: a «…» button, each action a row with its icon and full name, a disabled one disabled', () => {
	const { body } = render(ActionMenu, {
		props: {
			actions: [
				{ label: 'Imprimir', icon: 'printer', href: '/pedidos/1/impresion' },
				false,
				{ label: 'Cancelar pedido', icon: 'close', onclick: () => {} },
				{ label: 'Registrar pago', icon: 'wallet', href: '/despachos/1/pago', disabled: true }
			]
		}
	});
	const html = withoutComments(body);
	expect(html).toMatch(
		/<button[^>]*aria-label="Más acciones"[^>]*>\s*<svg[^>]*><use href="\/icons.svg#more"/
	);
	expect(html).toMatch(
		/<a[^>]*href="\/pedidos\/1\/impresion"[^>]*>\s*<svg[^>]*><use href="\/icons.svg#printer"><\/use><\/svg>\s*Imprimir\s*<\/a>/
	);
	expect(html).toMatch(
		/<button[^>]*>\s*<svg[^>]*><use href="\/icons.svg#close"><\/use><\/svg>\s*Cancelar pedido\s*<\/button>/
	);
	expect(html).toMatch(
		/<button[^>]*disabled[^>]*>\s*<svg[^>]*><use href="\/icons.svg#wallet"><\/use><\/svg>\s*Registrar pago\s*<\/button>/
	);
	expect(html).not.toContain('href="/despachos/1/pago"');
});

test('ActionMenu renders nothing for an empty list', () => {
	const { body } = render(ActionMenu, { props: { actions: [false] } });
	expect(withoutComments(body).trim()).toBe('');
});

test('ActionMenu: a link marked `reload` loads the whole page', () => {
	const { body } = render(ActionMenu, {
		props: {
			actions: [
				{ label: 'Imprimir', icon: 'printer', href: '/cuentas-de-cobro/1/impresion', reload: true },
				{ label: 'Editar', icon: 'edit', href: '/cuentas-de-cobro/1/editar' }
			]
		}
	});
	expect(body).toMatch(/<a[^>]*href="\/cuentas-de-cobro\/1\/impresion"[^>]*data-sveltekit-reload/);
	expect(body).not.toMatch(/<a[^>]*href="\/cuentas-de-cobro\/1\/editar"[^>]*data-sveltekit-reload/);
});

function searchFormOf(props: Record<string, unknown>): string[] {
	const body = withoutComments(render(ListSearchForm, { props }).body);
	return body.split(/<div class="search-form__row[^"]*">/).slice(1);
}

const RANGE = { from: '2026-10-01', to: '2026-10-31' };
const SUBMIT =
	/<button[^>]*type="submit"[^>]*aria-label="Buscar"[^>]*>[\s\S]*?<\/button>\s*<\/div>\s*<\/form>/;

test('ListSearchForm puts the dates first on their own row, then the text and extra fields, «Buscar» last', () => {
	const select = text('<div class="field"><select name="concepto"></select></div>');
	const [dates, last, ...rest] = searchFormOf({
		dates: RANGE,
		text: { label: 'Nombre', placeholder: 'Ej. Éxito', value: 'luz' },
		fields: select
	});
	expect(rest).toEqual([]);
	expect(dates).toMatch(
		/name="desde"[^>]*value="2026-10-01"[\s\S]*name="hasta"[^>]*value="2026-10-31"/
	);
	expect(dates).not.toContain('type="submit"');
	expect(last).toMatch(
		/name="texto"[^>]*value="luz"[\s\S]*name="concepto"[\s\S]*aria-label="Buscar"/
	);
	expect(last).toMatch(SUBMIT);
});

test('ListSearchForm labels every field above it, the dates with their own labels when given', () => {
	const [dates, last] = searchFormOf({
		dates: { ...RANGE, fromLabel: 'Entregas desde', toLabel: 'Entregas hasta' },
		text: { label: 'Producto' }
	});
	expect(dates).toMatch(
		/<label[^>]*for="search-desde"[^>]*>Entregas desde<\/label>\s*<input[^>]*id="search-desde"/
	);
	expect(dates).toMatch(
		/<label[^>]*for="search-hasta"[^>]*>Entregas hasta<\/label>\s*<input[^>]*id="search-hasta"/
	);
	expect(last).toMatch(
		/<label[^>]*for="search-texto"[^>]*>Producto<\/label>[\s\S]*id="search-texto"/
	);
	expect(searchFormOf({ dates: RANGE })[0]).toMatch(/>Desde<\/label>[\s\S]*>Hasta<\/label>/);
});

test('ListSearchForm with only dates or only a text field ends that one row with «Buscar»', () => {
	const onlyDates = searchFormOf({ dates: RANGE });
	const onlyText = searchFormOf({ text: { label: 'Nombre' } });
	expect(onlyDates).toHaveLength(1);
	expect(onlyDates[0]).toMatch(SUBMIT);
	expect(onlyText).toHaveLength(1);
	expect(onlyText[0]).not.toContain('name="desde"');
	expect(onlyText[0]).toMatch(SUBMIT);
});

test("ListSearchForm's text field is the clearable search input", () => {
	const [, last] = searchFormOf({ dates: RANGE, text: { label: 'Nombre', value: 'luz' } });
	expect(last).toMatch(
		/<span class="search-input[^"]*">\s*<input[^>]*name="texto"[^>]*type="search"/
	);
	expect(last).toMatch(/<button[^>]*type="button"[^>]*aria-label="Limpiar"/);
});
