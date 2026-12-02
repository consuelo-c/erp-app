import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ActionMenu from './ActionMenu.svelte';
import Button from './Button.svelte';
import Choice from './Choice.svelte';
import Field from './Field.svelte';
import { getMenu } from '$lib/navigation';
import MenuList from './MenuList.svelte';
import Modal from './Modal.svelte';
import SearchButton from './SearchButton.svelte';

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

test('MenuList: parents with a list carry ›, the open list marks its current page and ends with Volver', () => {
	const rendered = render(MenuList, {
		props: {
			menu: getMenu(['ADMIN']),
			currentHref: '/caja/registrar',
			parentLabel: 'Pagos/Efectivo',
			isParentListOpen: true,
			session: text('<p>Sesión</p>')
		}
	});
	const body = rendered.body.replaceAll(/<!--.*?-->/g, '');
	expect(body).toMatch(/Pagos\/Efectivo\s*<span class="menu-row__chevron/);
	expect(body).not.toMatch(/Contactos\s*<span class="menu-row__chevron/);
	expect(body).toMatch(/<a[^>]*href="\/caja\/registrar"[^>]*aria-current="page"[^>]*>Movimiento</);
	expect(body).toMatch(/<a[^>]*href="\/cuentas-de-cobro"[^>]*>Cuentas de cobro</);
	expect(body).toMatch(/menu-row--back[^>]*>[\s\S]*Volver/);
	expect(body.match(/aria-current="page"/g)).toHaveLength(1);
});

test('SearchButton reads «Buscar» with a magnifying glass, marked applied with its count', () => {
	const bodyOf = (props: { appliedCount: number; isExpanded?: boolean }) =>
		render(SearchButton, { props }).body.replaceAll(/<!--.*?-->/g, '');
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
	const html = body.replaceAll(/<!--.*?-->/g, '');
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
	expect(body.replaceAll(/<!--.*?-->/g, '').trim()).toBe('');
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
