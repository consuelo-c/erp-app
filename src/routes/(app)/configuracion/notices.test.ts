import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Ayuda from './ayuda/+page.svelte';
import BreB from './bre-b/+page.svelte';
import Etiquetas from './etiquetas/+page.svelte';
import Terminos from './terminos/+page.svelte';

const body = (component: never, data: object, form: object | null) =>
	render(component, { props: { data, form } as never }).body;

const editor = { text: 'Hola' };

test('Términos, Ayuda and Pagos Bre-B say «… guardado con éxito» at the top of the form', () => {
	const terms = body(Terminos as never, editor, { saved: true, text: 'Hola' });
	expect(terms).toContain('Términos guardados con éxito');
	expect(terms.indexOf('Términos guardados con éxito')).toBeLessThan(terms.indexOf('<textarea'));
	const help = body(Ayuda as never, editor, { saved: true, text: 'Hola' });
	expect(help).toContain('Ayuda guardada con éxito');
	expect(help).toContain('Ver en Ayuda');
	expect(terms + help).not.toContain('✓ Guardado');
	const breB = body(BreB as never, { breB: { qr: null, key: '' } }, { saved: true });
	expect(breB).toContain('Pagos Bre-B guardados con éxito');
	expect(breB).not.toContain('✓ Guardado');
});

test('Etiquetas says which of its three actions saved', () => {
	const data = { labels: [] };
	expect(body(Etiquetas as never, data, { saved: 'crear' })).toContain('Etiqueta creada con éxito');
	expect(body(Etiquetas as never, data, { saved: 'renombrar' })).toContain(
		'Etiqueta renombrada con éxito'
	);
	expect(body(Etiquetas as never, data, { saved: 'eliminar' })).toContain(
		'Etiqueta eliminada con éxito'
	);
	expect(body(Etiquetas as never, data, null)).not.toContain('con éxito');
});
