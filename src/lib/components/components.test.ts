import { readFileSync } from 'node:fs';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { beforeEach, expect, test, vi } from 'vitest';
import { page } from '$app/state';
import BottomNav from './BottomNav.svelte';
import AccordionMenu from './AccordionMenu.svelte';
import ActionMenu from './ActionMenu.svelte';
import Badge, { ORDER_STATUS_TONES } from './Badge.svelte';
import BreBBlock from './BreBBlock.svelte';
import Button from './Button.svelte';
import Chip from './Chip.svelte';
import IconButton from './IconButton.svelte';
import Switch from './Switch.svelte';
import Choice from './Choice.svelte';
import Field from './Field.svelte';
import ListAction from './ListAction.svelte';
import ListingCard from './ListingCard.svelte';
import ListingTable from './ListingTable.svelte';
import ListSearchForm from './ListSearchForm.svelte';
import NextStep from './NextStep.svelte';
import Pagination from './Pagination.svelte';
import { getMenu } from '#lib/navigation.ts';
import { linkTexts, withoutComments } from '#lib/test-html.ts';
import Modal from './Modal.svelte';
import PartialPaymentModal from './PartialPaymentModal.svelte';
import Popup from './Popup.svelte';
import SearchInput from './SearchInput.svelte';
import FormBanner from './FormBanner.svelte';
import HelpCallout from './HelpCallout.svelte';
import Drawer from './Drawer.svelte';
import Sidebar from './Sidebar.svelte';
import Select from './Select.svelte';
import Textarea from './Textarea.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://localhost/pedidos?texto=luz&desde=2026-10-01&orden=id&pagina=2') }
}));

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

test('Button has two variants: primary, and outlined for every other button', () => {
	const children = text('<span>Cancelar</span>');
	const outlined = render(Button, { props: { variant: 'outlined', children } });
	// @ts-expect-error `secondary` is no longer a variant
	const legacy = render(Button, { props: { variant: 'secondary', children } });
	expect(outlined.body).toContain('btn--outlined');
	expect(legacy.body).not.toContain('btn--secondary');
});

test('Modal is a native dialog labelled by its title', () => {
	const { body } = render(Modal, {
		props: { title: 'Cerrar sesión', body: 'Vuelves a entrar.', actions: text('<span></span>') }
	});
	const titleId = body.match(/<h2[^>]*id="([^"]+)"/)?.[1];
	expect(body).toContain('<dialog');
	expect(body).toContain(`aria-labelledby="${titleId}"`);
	expect(body).toMatch(/<dialog[^>]*\sautofocus/);
});

test('Popup is a native dialog with an eyebrow, a title, a close button, a body and a footer', () => {
	const { body } = render(Popup, {
		props: {
			eyebrow: 'Contar',
			title: 'Mantel blanco',
			children: text('<p>cuerpo</p>'),
			actions: text('<button>Enviar conteo</button>')
		}
	});
	const titleId = body.match(/<h2[^>]*id="([^"]+)"/)?.[1];
	expect(body).toContain('<dialog');
	expect(body).toContain(`aria-labelledby="${titleId}"`);
	expect(body).toMatch(/popup__eyebrow[^>]*>Contar</);
	expect(body).toContain('Mantel blanco');
	expect(body).toContain('aria-label="Cerrar"');
	expect(body).toMatch(/class="popup__body[^"]*"><p>cuerpo<\/p>/);
	expect(body).toMatch(/class="popup__actions[^"]*"><button>Enviar conteo/);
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

test('Choice draws only the grid layout as a segmented bar', () => {
	const chips = text('<label class="chip"></label>');
	const bodyOf = (layout: 'grid' | 'scroll' | 'stack' | 'none') =>
		render(Choice, { props: { layout, children: chips } }).body;
	expect(bodyOf('grid')).toMatch(/class="choice__options choice__bar[^"]*"><label/);
	expect(bodyOf('stack')).toMatch(/class="choice__stack[^"]*"><label/);
	expect(bodyOf('scroll')).toMatch(/class="chip-row[^"]*"><label/);
	for (const layout of ['stack', 'scroll', 'none'] as const) {
		expect(bodyOf(layout)).not.toContain('choice__bar');
	}
	expect(bodyOf('none')).not.toContain('choice__group');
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

test('ActionMenu: a «…» button, each action a row with its icon and full name, a disabled one disabled', () => {
	const { body } = render(ActionMenu, {
		props: {
			actions: [
				{ label: 'Imprimir', icon: 'printer', group: 'view', href: '/pedidos/1/impresion' },
				false,
				{ label: 'Cancelar pedido', icon: 'close', group: 'danger', onclick: () => {} },
				{
					label: 'Registrar pago',
					icon: 'wallet',
					group: 'money',
					href: '/despachos/1/pago',
					disabled: true
				}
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
		/<button[^>]*disabled[^>]*>\s*<svg[^>]*><use href="\/icons.svg#wallet"><\/use><\/svg>\s*<span[^>]*>\s*<span[^>]*>Registrar pago<\/span>[\s\S]*<\/button>/
	);
	expect(html).not.toContain('href="/despachos/1/pago"');
});

test('ActionMenu: a disabled item with a reason reads it as a second line and never links', () => {
	const { body } = render(ActionMenu, {
		props: {
			actions: [
				{
					label: 'Registrar pago',
					icon: 'wallet',
					group: 'money',
					href: '/pedidos/1/pago',
					disabled: true,
					reason: 'Este pedido ya está pagado.'
				}
			]
		}
	});
	const html = withoutComments(body);
	expect(html).toMatch(
		/<button[^>]*disabled[^>]*>[\s\S]*Registrar pago[\s\S]*<small[^>]*>Este pedido ya está pagado\.<\/small>\s*<\/span>\s*<\/button>/
	);
	expect(html).not.toContain('href="/pedidos/1/pago"');
});

test('ActionMenu: rows sorted by group, one hairline between non-empty groups, none at the ends, danger last', () => {
	const { body } = render(ActionMenu, {
		props: {
			actions: [
				{ label: 'Eliminar', icon: 'trash', group: 'danger', onclick: () => {} },
				{ label: 'Nota B', icon: 'sticky-note', group: 'notes', onclick: () => {} },
				{ label: 'Editar', icon: 'edit', group: 'edit', onclick: () => {} },
				{ label: 'Historial', icon: 'file', group: 'view', onclick: () => {} },
				{ label: 'Imprimir', icon: 'printer', group: 'view', onclick: () => {} },
				{ label: 'Cobrar', icon: 'wallet', group: 'danger', onclick: () => {} }
			]
		}
	});
	const html = withoutComments(body);
	const order = [
		...html.matchAll(/Historial|Imprimir|Editar|Nota B|Eliminar|Cobrar|role="separator"/g)
	].map(([found]) => found);
	expect(order).toEqual([
		'Historial',
		'Imprimir',
		'role="separator"',
		'Editar',
		'role="separator"',
		'Nota B',
		'role="separator"',
		'Eliminar',
		'Cobrar'
	]);
});

test('ActionMenu: the toggle announces a popup and the list stays a disclosure', () => {
	const { body } = render(ActionMenu, {
		props: { actions: [{ label: 'Editar', icon: 'edit', group: 'edit', onclick: () => {} }] }
	});
	const html = withoutComments(body);
	expect(html).toMatch(/<button[^>]*aria-haspopup="true"/);
	expect(html).not.toContain('role="menu"');
});

test('ActionMenu renders nothing for an empty list', () => {
	const { body } = render(ActionMenu, { props: { actions: [false] } });
	expect(withoutComments(body).trim()).toBe('');
});

test('ActionMenu: a link marked `reload` loads the whole page', () => {
	const { body } = render(ActionMenu, {
		props: {
			actions: [
				{
					label: 'Imprimir',
					icon: 'printer',
					group: 'view',
					href: '/cuentas-de-cobro/1/impresion',
					reload: true
				},
				{ label: 'Editar', icon: 'edit', group: 'edit', href: '/cuentas-de-cobro/1/editar' }
			]
		}
	});
	expect(body).toMatch(/<a[^>]*href="\/cuentas-de-cobro\/1\/impresion"[^>]*data-sveltekit-reload/);
	expect(body).not.toMatch(/<a[^>]*href="\/cuentas-de-cobro\/1\/editar"[^>]*data-sveltekit-reload/);
});

test('ListSearchForm renders a submit button with the visible text «Buscar»', () => {
	const body = withoutComments(
		render(ListSearchForm, { props: { text: { label: 'Nombre' } } }).body
	);
	expect(body).toMatch(/<button[^>]*type="submit"[^>]*>\s*Buscar\s*<\/button>/);
});

const DEFAULT_URL = 'http://localhost/pedidos?texto=luz&desde=2026-10-01&orden=id&pagina=2';

function atUrl(url: string): void {
	Object.assign(page, { url: new URL(url) });
}

beforeEach(() => atUrl(DEFAULT_URL));

function searchFormOf(props: Record<string, unknown>): string[] {
	const body = withoutComments(render(ListSearchForm, { props }).body);
	return body.split(/<div class="search-form__row[^"]*">/).slice(1);
}

const RANGE = { from: '2026-10-01', to: '2026-10-31' };
const SUBMIT = /<button[^>]*type="submit"[^>]*>[\s\S]*?Buscar<\/button>\s*<\/div>\s*<\/form>/;

test('ListSearchForm renders «Filtros» first, then the dates, the text and extra fields, «Buscar» last', () => {
	const select = text('<div class="field"><select name="concepto"></select></div>');
	const body = withoutComments(
		render(ListSearchForm, {
			props: {
				dates: RANGE,
				text: { label: 'Nombre', placeholder: 'Ej. Éxito', value: 'luz' },
				fields: select,
				clearHref: '?limpiar'
			}
		}).body
	);
	expect(body).toMatch(
		/<form[^>]*>\s*<div class="search-form__head[^"]*">\s*<span[^>]*>Filtros<\/span>[\s\S]*name="desde"[^>]*value="2026-10-01"[\s\S]*name="hasta"[^>]*value="2026-10-31"[\s\S]*name="texto"[^>]*value="luz"[\s\S]*name="concepto"[\s\S]*type="submit"/
	);
	expect(body).toMatch(SUBMIT);
	expect(body).not.toContain('search-form__row--compact');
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
		/<label[^>]*for="search-hasta"[^>]*>Entregas hasta<\/label>[\s\S]*?<input[^>]*id="search-hasta"/
	);
	expect(last).toMatch(
		/<label[^>]*for="search-texto"[^>]*>Producto<\/label>[\s\S]*id="search-texto"/
	);
	expect(searchFormOf({ dates: RANGE })[0]).toMatch(/>Desde<\/label>[\s\S]*>Hasta<\/label>/);
});

test('«Limpiar filtros» sits on the header line, after «Filtros», linking to the given target', () => {
	const body = withoutComments(
		render(ListSearchForm, {
			props: { text: { label: 'Nombre' }, clearHref: '/reportes/subalquiler' }
		}).body
	);
	expect(body).toMatch(
		/<div class="search-form__head[^"]*">\s*<span[^>]*>Filtros<\/span>\s*<a [^>]*href="\/reportes\/subalquiler"[^>]*>Limpiar filtros<\/a>/
	);
});

test('«Limpiar filtros» shows only when the URL carries a value for a field of the form', () => {
	const props = {
		text: { label: 'Nombre' },
		kept: { orden: 'id', dir: 'desc' },
		fieldNames: ['categoria'],
		clearHref: '?limpiar'
	};
	const clearOf = (url: string): boolean => {
		atUrl(url);
		return render(ListSearchForm, { props }).body.includes('Limpiar filtros');
	};
	expect(clearOf('http://localhost/pedidos?texto=luz')).toBe(true);
	expect(clearOf('http://localhost/pedidos?categoria=CHAIRS_TABLES')).toBe(true);
	expect(clearOf('http://localhost/pedidos?orden=id&dir=desc')).toBe(false);
	expect(clearOf('http://localhost/pedidos?pagina=2')).toBe(false);
	expect(clearOf('http://localhost/pedidos?volver=%2Fcaja&aviso=ok&pedido=3')).toBe(false);
	expect(clearOf('http://localhost/pedidos?desde=2026-10-01')).toBe(false);
	expect(clearOf('http://localhost/pedidos?texto=')).toBe(false);
	expect(clearOf('http://localhost/pedidos')).toBe(false);
});

test('without a clear target the form shows no «Limpiar filtros»', () => {
	expect(render(ListSearchForm, { props: { dates: RANGE } }).body).not.toContain('Limpiar filtros');
});

test('with a date set, the clear-dates link is the eyebrow on Hasta, emptying both dates and keeping the rest', () => {
	const [dates] = searchFormOf({ dates: { from: '2026-10-01', to: undefined } });
	expect(dates).toMatch(
		/<div class="field__head[^"]*">\s*<label[^>]*for="search-hasta"[^>]*>Hasta<\/label>\s*<a class="search-form__all-dates[^"]*" href="\?texto=luz&amp;orden=id&amp;desde=&amp;hasta="[^>]*>Todas las fechas<\/a>/
	);
	expect(dates).not.toMatch(/field__head">\s*<label[^>]*for="search-desde"/);
	expect(dates.match(/Todas las fechas/g)).toHaveLength(1);
});

test("the eyebrow keeps each screen's wording", () => {
	const [dates] = searchFormOf({
		dates: { from: '2026-10-01', to: undefined },
		allDatesLabel: 'Ver todas'
	});
	expect(dates).toMatch(/>Ver todas<\/a>/);
	expect(dates).not.toContain('Todas las fechas');
});

test('a required range, which its screen defaults, has no eyebrow', () => {
	const [dates] = searchFormOf({ dates: { ...RANGE, isRequired: true } });
	expect(dates).not.toContain('Todas las fechas');
	expect(dates).not.toContain('field__head');
});

test('with no date set, there is no eyebrow', () => {
	const [dates] = searchFormOf({ dates: { from: undefined, to: undefined } });
	expect(dates).not.toContain('Todas las fechas');
	expect(dates).not.toContain('field__head');
});

test('ListSearchForm carries the kept params as hidden inputs, skipping the unset ones', () => {
	const body = render(ListSearchForm, {
		props: { dates: RANGE, kept: { orden: 'id', dir: undefined } }
	}).body;
	expect(body).toMatch(/<input type="hidden" name="orden" value="id"/);
	expect(body).not.toContain('name="dir"');
});

test('ListSearchForm with only dates or only a text field still ends with «Buscar»', () => {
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

test('ListSearchForm renders «Buscar» unhighlighted until the form changes', () => {
	const body = render(ListSearchForm, { props: { dates: RANGE, text: { label: 'Nombre' } } }).body;
	expect(body).not.toContain('search-form__submit--changed');
});

function getButtons(html: string): string[] {
	return [...html.matchAll(/<button[^>]*>/g)].map(([tag]) => tag);
}

function getLinkHrefs(html: string): string[] {
	return [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href);
}

test('AccordionMenu: every parent is a button, never a link, a single-page parent included', () => {
	const menu = getMenu(['DRIVER']);
	const { body } = render(AccordionMenu, { props: { menu, currentHref: '/horas' } });
	expect(menu.some(({ children }) => 1 === children.length)).toBe(true);
	expect(getButtons(body)).toHaveLength(menu.length);
	for (const parent of menu) {
		expect(body).toMatch(new RegExp(`<button[^>]*>(?:(?!</button>)[\\s\\S])*${parent.label}`));
	}
	expect(getLinkHrefs(body)).toEqual(['/horas']);
});

test('AccordionMenu opens only the parent holding the current page, its pages the only links, the current one marked', () => {
	const menu = getMenu(['ADMIN']);
	const { body } = render(AccordionMenu, { props: { menu, currentHref: '/caja' } });
	const expandedStates = getButtons(body).map((tag) => tag.match(/aria-expanded="(\w+)"/)?.[1]);
	expect(expandedStates).toEqual(menu.map(({ label }) => ('Dinero' === label ? 'true' : 'false')));
	expect(getLinkHrefs(body)).toEqual(['/cuentas-de-cobro', '/caja', '/efectivo']);
	expect(body.match(/aria-current="page"/g)).toHaveLength(1);
	expect(body).toMatch(/<a [^>]*href="\/caja"[^>]*aria-current="page"/);
});

test('AccordionMenu draws no subheading: Configuración ends with its two payroll pages', () => {
	const menu = getMenu(['ADMIN']);
	const { body } = render(AccordionMenu, { props: { menu, currentHref: '/configuracion' } });
	expect(body).not.toContain('>Nómina<');
	expect(body.indexOf('Logins')).toBeLessThan(body.indexOf('Parámetros de nómina'));
	expect(body.indexOf('Parámetros de nómina')).toBeLessThan(body.indexOf('Festivos'));
});

test('AccordionMenu with no current page opens no parent and renders no link', () => {
	const menu = getMenu(['ADMIN']);
	const { body } = render(AccordionMenu, { props: { menu } });
	expect(getButtons(body)).toHaveLength(menu.length);
	expect(body).not.toContain('aria-expanded="true"');
	expect(getLinkHrefs(body)).toEqual([]);
});

test('ListAction: a link with a plus icon and its label, no «…» without extra actions', () => {
	const { body } = render(ListAction, { props: { label: 'Nuevo login', href: '/logins/nuevo' } });
	expect(body).toMatch(/<a class="list-action[^>]*href="\/logins\/nuevo"/);
	expect(body).toContain('#plus');
	expect(body).toContain('Nuevo login');
	expect(body).not.toContain('Más acciones');
});

test('ListAction: without href it is a button', () => {
	const { body } = render(ListAction, { props: { label: 'Nueva etiqueta', onclick: () => {} } });
	expect(body).toMatch(/<button type="button" class="list-action/);
});

test('ListAction: the label sits in its own span that CSS ellipsizes at 20 characters', () => {
	const { body } = render(ListAction, {
		props: { label: 'Una etiqueta larguísima aquí', href: '/x' }
	});
	expect(body).toMatch(
		/<span class="list-action__label[^"]*">Una etiqueta larguísima aquí<\/span>/
	);
});

test('ListAction: extra actions go in the «…» menu beside the button', () => {
	const { body } = render(ListAction, {
		props: {
			label: 'Nuevo',
			href: '/x',
			more: [{ label: 'Ver todo', icon: 'file', group: 'view', href: '/todo' }]
		}
	});
	expect(body).toContain('Más acciones');
	expect(body).toContain('Ver todo');
});

test('Textarea is a styled textarea of 3 rows by default, and carries aria-invalid for its error style', () => {
	const plain = withoutComments(
		render(Textarea, { props: { id: 'nota', name: 'note', value: 'Hola' } }).body
	);
	const invalid = withoutComments(
		render(Textarea, { props: { id: 'nota', 'aria-invalid': 'true' } }).body
	);
	const taller = withoutComments(render(Textarea, { props: { rows: 5 } }).body);
	expect(plain).toMatch(
		/<textarea(?=[^>]*class="textarea)(?=[^>]*name="note")[^>]*>Hola<\/textarea>/
	);
	expect(plain).toMatch(/<textarea[^>]*rows="3"/);
	expect(plain).not.toContain('aria-invalid');
	expect(invalid).toMatch(/<textarea[^>]*aria-invalid="true"/);
	expect(taller).toMatch(/<textarea[^>]*rows="5"/);
});

test('Choice with an error outlines the whole group and shows the message instead of the hint', () => {
	const chips = text('<label class="chip"></label>');
	const invalid = render(Choice, {
		props: { legend: 'Quién', hint: 'Pista', error: 'Escoge quién transporta', children: chips }
	});
	const ok = render(Choice, { props: { legend: 'Quién', hint: 'Pista', children: chips } });
	const html = withoutComments(invalid.body);
	expect(html).toMatch(/<fieldset[^>]*class="choice[^"]*choice--invalid/);
	expect(html).toMatch(/<p[^>]*class="choice__error[^"]*"[^>]*>Escoge quién transporta<\/p>/);
	expect(html).not.toContain('Pista');
	expect(withoutComments(ok.body)).not.toContain('choice--invalid');
	expect(withoutComments(ok.body)).toContain('Pista');
});

test('FormBanner is the error notice a form starts with, found by the submit helper', () => {
	const shown = render(FormBanner, { props: { message: 'Revisa los campos' } });
	const html = withoutComments(shown.body);
	expect(html).toMatch(/<div[^>]*data-form-banner[^>]*>\s*<div class="notice notice--error[^"]*"/);
	expect(html).toContain('Revisa los campos');
	expect(withoutComments(render(FormBanner, { props: {} }).body)).not.toContain('notice');
});

test('Select and Textarea carry aria-invalid, which outlines them in red', () => {
	const select = render(Select, { props: { 'aria-invalid': true, children: text('') } });
	expect(select.body).toContain('aria-invalid="true"');
	const area = render(Textarea, { props: { 'aria-invalid': true } });
	expect(area.body).toContain('aria-invalid="true"');
});

test('BreBBlock: logo instead of the word, key and «Copiar» in one row, before the QR', () => {
	const { body } = render(BreBBlock, {
		props: { qr: 'data:image/png;base64,AAAA', llave: '@consuelo' }
	});
	expect(body).toMatch(/<img[^>]*src="[^"]*bre-b-logo\.svg"[^>]*alt="Bre-B"/);
	expect(body).not.toContain('Paga con Bre-B');
	const row = body.match(/<div class="breb__row[^"]*">(.*?)<\/div>/s)?.[1] ?? '';
	expect(row).toContain('Llave: @consuelo');
	expect(row).toMatch(/<button[^>]*type="button"[^>]*>[\s\S]*Copiar/);
	expect(body.indexOf('breb__row')).toBeLessThan(body.indexOf('breb__qr'));
});

test('BreBBlock: «Copiar» works with no hydration, through an inline script', () => {
	const { head, body } = render(BreBBlock, { props: { qr: 'x', llave: '@consuelo' } });
	expect(body).toMatch(/<button[^>]*data-copy="@consuelo"/);
	expect(head).toMatch(
		/<script>[\s\S]*\[data-copy\][\s\S]*clipboard\.writeText[\s\S]*Copiado[\s\S]*<\/script>/
	);
});

test('BreBBlock renders nothing without a llave', () => {
	expect(render(BreBBlock, { props: { qr: 'x', llave: '' } }).body).not.toContain('breb');
});

test('HelpCallout is a button named by its label, with the content, link included', () => {
	const { body } = render(HelpCallout, {
		props: { label: 'Qué se copió', children: text('Ver <a href="/x">la cotización</a>') }
	});
	expect(body).toMatch(/<button[^>]*aria-label="Qué se copió"/);
	expect(body).toContain('<a href="/x">la cotización</a>');
});

test('Badge renders its tone class, Confirmado included', () => {
	const confirmed = render(Badge, {
		props: { tone: ORDER_STATUS_TONES.CONFIRMED, children: text('Confirmado') }
	}).body;
	expect(confirmed).toContain('badge badge--confirmed');
	expect(confirmed).toContain('Confirmado');
});

test('Badge shows one symbol per order status and per generic tone, hidden from screen readers', () => {
	const symbols = {
		CONFIRMED: '●',
		PICKED: '▣',
		OUT_FOR_DELIVERY: '➜',
		DELIVERED: '✓',
		OUT_FOR_PICKUP: '↩',
		COMPLETED: '◆',
		CANCELLED: '×'
	} as const;
	for (const [status, symbol] of Object.entries(symbols)) {
		const tone = ORDER_STATUS_TONES[status as keyof typeof symbols];
		const { body } = render(Badge, { props: { tone, children: text('Estado') } });
		expect(body).toMatch(
			new RegExp(`<span class="badge__symbol[^"]*" aria-hidden="true">${symbol}</span>`)
		);
	}
	const generic = { success: '✓', warning: '!', info: 'i', error: '×' } as const;
	for (const [tone, symbol] of Object.entries(generic)) {
		const { body } = render(Badge, {
			props: { tone: tone as keyof typeof generic, children: text('Estado') }
		});
		expect(body).toContain(`aria-hidden="true">${symbol}</span>`);
	}
	expect(render(Badge, { props: { children: text('Sin tono') } }).body).not.toContain(
		'badge__symbol'
	);
});

test('Badge has no draft tone', () => {
	const draft = render(Badge, {
		// @ts-expect-error `draft` is no longer a tone
		props: { tone: 'draft', children: text('Borrador') }
	}).body;
	expect(draft).not.toContain('badge__symbol');
});

test('Sidebar renders the groups, marks the current page and keeps its group open and locked', () => {
	const menu = getMenu(['ADMIN']);
	const { body } = render(Sidebar, {
		props: { menu, currentHref: '/caja', username: 'maria', pathname: '/caja' }
	});
	for (const { label } of menu) {
		expect(body).toContain(label);
	}
	expect(body).toMatch(/<a [^>]*href="\/caja"[^>]*aria-current="page"/);
	expect(body).toMatch(
		/<button[^>]*aria-expanded="true"[^>]*aria-disabled="true"[^>]*>(?:(?!<\/button>)[\s\S])*Dinero/
	);
	expect(body.match(/aria-disabled="true"/g)).toHaveLength(1);
});

test('Sidebar footer shows the initial and the labelled Ayuda and Cerrar sesión buttons', () => {
	const menu = getMenu(['ADMIN']);
	const home = render(Sidebar, {
		props: { menu, currentHref: '/caja', username: 'maria', pathname: '/caja' }
	}).body;
	expect(home).toMatch(/nav-footer__avatar[^>]*>M</);
	expect(home).toMatch(/<a [^>]*href="\/ayuda"[^>]*aria-label="Ayuda"[^>]*title="Ayuda"/);
	expect(home).toMatch(/<button[^>]*aria-label="Cerrar sesión"[^>]*title="Cerrar sesión"/);
	expect(home).not.toMatch(/<a [^>]*href="\/ayuda"[^>]*aria-current/);
	const help = render(Sidebar, {
		props: { menu, username: 'maria', pathname: '/ayuda' }
	}).body;
	expect(help).toMatch(/<a [^>]*href="\/ayuda"[^>]*aria-current="page"/);
});

test('Drawer is a modal sheet: its footer comes before the tree and it has no logo', () => {
	const menu = getMenu(['DRIVER']);
	const { body } = render(Drawer, {
		props: { open: true, menu, currentHref: '/horas', username: 'luis', onclose: () => {} }
	});
	expect(body).toContain('aria-modal="true"');
	expect(body.indexOf('nav-footer')).toBeLessThan(body.indexOf('accordion__item'));
	expect(body).not.toContain('<img');
});

test('BottomNav marks «Más» current only when no slot is', () => {
	const items = (current: string | undefined) => [
		{ label: 'Pedidos', icon: 'truck' as const, href: '/pedidos', isCurrent: 'a' === current },
		{ label: 'Caja', icon: 'wallet' as const, href: '/caja', isCurrent: 'b' === current },
		{ label: 'Más', icon: 'more' as const, onclick: () => {}, isFallback: true }
	];
	const onSlot = render(BottomNav, { props: { items: items('a') } }).body;
	expect(onSlot.match(/aria-current="page"/g)).toHaveLength(1);
	expect(onSlot).toMatch(/aria-current="page"[^>]*>(?:(?!<\/a>).)*Pedidos/s);
	const elsewhere = render(BottomNav, { props: { items: items(undefined) } }).body;
	expect(elsewhere.match(/aria-current="page"/g)).toHaveLength(1);
	expect(elsewhere).toMatch(/<button[^>]*aria-current="page"/);
});

test('NextStep: renders nothing with no action, the context line otherwise', () => {
	expect(withoutComments(render(NextStep, { props: { context: 'Ahora: Listo' } }).body)).toBe('');
	const { body } = render(NextStep, {
		props: { context: 'Ahora: Listo · Sigue: En ruta', primary: { label: 'Marcar', href: '/x' } }
	});
	expect(body).toContain('aria-label="Siguiente paso"');
	expect(body).toContain('Ahora: Listo · Sigue: En ruta');
});

test('NextStep: the secondary comes before the primary, and a disabled action shows its reason', () => {
	const { body } = render(NextStep, {
		props: {
			secondary: { label: 'Cobrar', href: '/pagos' },
			primary: { label: 'Marcar', disabled: true, reason: 'Sin conexión.' }
		}
	});
	expect(body.indexOf('Cobrar')).toBeGreaterThan(-1);
	expect(body.indexOf('Cobrar')).toBeLessThan(body.indexOf('Marcar'));
	expect(body).toMatch(/<a [^>]*href="\/pagos"[^>]*btn--outlined/);
	expect(body).toMatch(/<button[^>]*disabled[^>]*>[^]*?Marcar/);
	expect(body).toContain('Sin conexión.');
});

test('Pagination: its links keep the query, drop `pagina` for page 1 and set it for the others', () => {
	atUrl('http://localhost/pedidos?texto=luz&desde=2026-10-01&orden=id&pagina=2');
	const { body } = render(Pagination, { props: { current: 2, count: 3 } });
	const hrefs = [...body.matchAll(/href="([^"]*)"/g)].map((match) =>
		match[1].replaceAll('&amp;', '&')
	);
	expect(hrefs).toEqual([
		'?texto=luz&desde=2026-10-01&orden=id',
		'?texto=luz&desde=2026-10-01&orden=id',
		'?texto=luz&desde=2026-10-01&orden=id&pagina=3',
		'?texto=luz&desde=2026-10-01&orden=id&pagina=3'
	]);
});

test('Switch reads «No» when off and «Sí» when on', () => {
	const off = render(Switch, { props: { label: 'Cliente frecuente', checked: false } });
	const on = render(Switch, { props: { label: 'Incluye transporte', checked: true } });
	expect(off.body).toContain('role="switch"');
	expect(off.body).toMatch(/switch__state[^>]*>No</);
	expect(on.body).toMatch(/switch__state[^>]*>Sí</);
	expect(on.body).toContain('checked');
});

test('a selected Chip shows a ✓ and an unselected one an empty ring', () => {
	const style = readFileSync('src/lib/components/Chip.svelte', 'utf8').split('<style>')[1];
	const ring = style.match(/\.chip::before \{[^}]*\}/)![0];
	const selected = style.match(/\.chip:has\(input:checked\)::before \{[^}]*\}/)![0];
	expect(ring).toContain("content: ''");
	expect(selected).toContain("content: '✓'");
	const chip = render(Chip, { props: { label: 'Activo', type: 'radio', checked: true } });
	expect(chip.body).toContain('type="radio"');
	expect(chip.body).toContain('checked');
});

test('a disabled Button, IconButton or Chip carries the disabled attribute', () => {
	const children = text('<span>Guardar</span>');
	expect(render(Button, { props: { disabled: true, children } }).body).toMatch(
		/<button[^>]* disabled/
	);
	expect(
		render(IconButton, { props: { icon: 'trash', label: 'Quitar', disabled: true } }).body
	).toMatch(/<button[^>]* disabled/);
	expect(render(Chip, { props: { label: 'No', type: 'radio', disabled: true } }).body).toMatch(
		/<input[^>]* disabled/
	);
});

test('PartialPaymentModal opens its dialog only for a partly paid cuenta that is not Anulada', () => {
	const props = { action: 'imprimir' as const, onconfirm: () => {} };
	const partly = render(PartialPaymentModal, {
		props: { ...props, receivable: { paid: 400000, balance: 600000, isVoid: false } }
	}).body;
	expect(partly).toContain('<dialog');
	expect(partly).toContain('Usted va a imprimir una cuenta de cobro con');
	expect(partly).toMatch(/class="phrase[^"]*"[^>]*>Abono y Saldo pendiente</);
	expect(partly).toContain('Pagado $400.000');
	expect(partly).toContain('Saldo $600.000');
	expect(partly).toContain('Imprimir de todos modos');
	expect(partly).toContain('Cancelar');
	for (const receivable of [
		{ paid: 0, balance: 1000, isVoid: false },
		{ paid: 1000, balance: 0, isVoid: false },
		{ paid: 400, balance: 600, isVoid: true }
	]) {
		expect(render(PartialPaymentModal, { props: { ...props, receivable } }).body).not.toContain(
			'<dialog'
		);
	}
});

test('PartialPaymentModal has a download wording', () => {
	const { body } = render(PartialPaymentModal, {
		props: {
			action: 'descargar',
			onconfirm: () => {},
			receivable: { paid: 400, balance: 600, isVoid: false }
		}
	});
	expect(body).toContain('Usted va a descargar una cuenta de cobro con');
	expect(body).toContain('Descargar de todos modos');
});

type Person = { id: number; name: string; phone: string };

const people: Person[] = [{ id: 7, name: 'Ana Restrepo', phone: '310 442 0000' }];

const tableColumns = [
	{ key: 'name', label: 'Nombre', sort: 'name', main: true },
	{ key: 'badges', label: 'Etiquetas', badges: true },
	{ key: 'phone', label: 'Teléfono' }
];

const tableSnippets = {
	cell: createRawSnippet((row: () => Person, column: () => { key: string }) => ({
		render: () => `<span>${'name' === column().key ? row().name : row().phone}</span>`
	})),
	badges: createRawSnippet((row: () => Person) => ({
		render: () => `<b>Etiqueta ${row().id}</b>`
	}))
};

function tableOf(extra: Record<string, unknown> = {}): string {
	return withoutComments(
		render(ListingTable<Person>, {
			props: {
				columns: tableColumns,
				rows: people,
				rowKey: (row: Person) => row.id,
				active: { column: 'name', direction: 'asc' },
				...tableSnippets,
				...extra
			}
		}).body
	);
}

test('ListingTable builds its headings from the columns: only sortable ones sort, by the given key', () => {
	const html = tableOf();
	expect(html).toMatch(
		/<th class="sort-header[^"]*" aria-sort="ascending"><a [^>]*href="\?[^"]*orden=name/
	);
	expect(html).toContain('>Etiquetas</th>');
	expect(html).toContain('>Teléfono</th>');
	expect(html).not.toMatch(/<a [^>]*>Teléfono/);
	expect(html).not.toContain('Acciones');
});

test('ListingTable opens the record from a link in its main cell, and has an actions column only with actions', () => {
	const html = tableOf({
		href: (row: Person) => `/contactos/${row.id}`,
		actionsLabel: 'Contactar',
		actions: createRawSnippet(() => ({ render: () => '<a href="tel:1">Llamar</a>' }))
	});
	expect(linkTexts(html, '/contactos/7')).toEqual(['Ana Restrepo']);
	expect(html).toContain('<b>Etiqueta 7</b>');
	expect(html).toMatch(/Contactar<\/th>/);
	expect(html).toContain('<a href="tel:1">Llamar</a>');
});

test('ListingTable: a row with no screen opens a panel under itself, closed at first', () => {
	const html = tableOf({
		panel: createRawSnippet((row: () => Person) => ({
			render: () => `<p>Detalle de ${row().name}</p>`
		}))
	});
	expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>\s*<span>Ana Restrepo<\/span>/);
	expect(html).not.toContain('Detalle de');
});

test('ListingCard shows badges in its head, the main line as the link, a smaller secondary line and a primary action', () => {
	const html = withoutComments(
		render(ListingCard, {
			props: {
				href: '/contactos/7',
				badges: text('<b>Cliente</b>'),
				children: text('Ana Restrepo'),
				secondary: text('310 442 0000'),
				action: text('<a href="https://wa.me/57">WhatsApp</a>')
			}
		}).body
	);
	expect(html.indexOf('<b>Cliente</b>')).toBeLessThan(html.indexOf('Ana Restrepo'));
	expect(linkTexts(html, '/contactos/7')).toEqual(['Ana Restrepo']);
	expect(html.indexOf('Ana Restrepo')).toBeLessThan(html.indexOf('310 442 0000'));
	expect(linkTexts(html, 'https://wa.me/57')).toEqual(['WhatsApp']);
});

test('ListingCard shows the amount on its right edge when the listing has no action', () => {
	const html = withoutComments(
		render(ListingCard, { props: { children: text('Luz'), amount: text('$ 50.000') } }).body
	);
	expect(html.indexOf('Luz')).toBeLessThan(html.indexOf('$ 50.000'));
});

test('ListingTable: an info column has a button that opens the panel under the row, closed at first', () => {
	const html = tableOf({
		columns: [...tableColumns, { key: 'info', label: 'ⓘ', info: true }],
		href: (row: Person) => `/contactos/${row.id}`,
		panel: createRawSnippet((row: () => Person) => ({
			render: () => `<p>Detalle de ${row().name}</p>`
		}))
	});
	expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-label="Más información"/);
	expect(linkTexts(html, '/contactos/7')).toEqual(['Ana Restrepo']);
	expect(html).not.toContain('Detalle de');
});

test('ListingCard has an ⓘ button that opens its details, closed at first', () => {
	const html = withoutComments(
		render(ListingCard, {
			props: {
				href: '/caja/1',
				children: text('Otro ingreso'),
				amount: text('$ 50.000'),
				details: text('<p>Registró manager</p>')
			}
		}).body
	);
	expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-label="Más información"/);
	expect(html).toContain('$ 50.000');
	expect(html).not.toContain('Registró manager');
});

test('ListingCard with details and no screen opens them from its main line too, closed at first', () => {
	const html = withoutComments(
		render(ListingCard, {
			props: { children: text('Otro ingreso'), details: text('<p>Registró manager</p>') }
		}).body
	);
	expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Otro ingreso<\/button>/);
	expect(html).not.toContain('Registró manager');
});
