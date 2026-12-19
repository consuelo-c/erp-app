import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { ContactLabel } from '#lib/contact-labels.ts';
import type { Contact } from '#lib/server/services/contacts.ts';
import ContactMatches from '../ContactMatches.svelte';
import NameField from '../NameField.svelte';
import PhoneField from '../PhoneField.svelte';
import ContactForm from './ContactForm.svelte';

const labels: ContactLabel[] = [
	{ key: 'CHEF', name: 'Chef' },
	{ key: 'DECORATOR', name: 'Decorador' },
	{ key: 'TRANSPORTER', name: 'Transportador' },
	{ key: 'BANNED', name: 'Vetado' }
];

const contact: Contact = {
	id: 1,
	phone: '573104428890',
	whatsapp: null,
	fullName: 'Carlos Ruiz',
	documentId: '71234567',
	hasAutoDocument: false,
	labels: ['BANNED', 'CHEF'],
	email: null,
	address1: null,
	address2: null,
	bankAccount: null,
	isEmployee: false,
	isEmployed: false
};

function renderForm(props: { contact: Contact | null; canEditLockedFields: boolean }): string {
	return render(ContactForm, { props: { ...props, labels, form: null } }).body;
}

test('for Sales the etiquetas read locked, by name, and still post their keys', () => {
	const body = renderForm({ contact, canEditLockedFields: false });
	expect(body).toContain('Chef · Vetado');
	expect(body).toContain('Solo Gerente o Administrador lo cambian');
	expect(body).toContain('type="hidden" name="labels" value="BANNED"');
	expect(body).not.toContain('type="checkbox"');
	expect(renderForm({ contact: null, canEditLockedFields: false })).toContain('Ninguna');
});

test('for the manager, one chip per etiqueta in the setting, Vetado in the danger tone', () => {
	const body = renderForm({ contact, canEditLockedFields: true });
	expect(body.match(/name="labels"/g)).toHaveLength(4);
	expect(body).toMatch(/chip--error[^"]*">(<!--[^>]*-->)*<input[^>]*value="BANNED"/);
});

test('an etiqueta refused by its whole path is marked on the etiquetas field', () => {
	const form = { message: 'Revisa', errors: { 'labels.0': 'Esa etiqueta no vale' }, values: {} };
	const body = render(ContactForm, {
		props: { contact, canEditLockedFields: true, labels, form }
	}).body;
	expect(body).toContain('Esa etiqueta no vale');
});

test('only a new contact takes «Nota», its first nota; neither form has «Notas»', () => {
	const created = renderForm({ contact: null, canEditLockedFields: true });
	expect(created).toContain('name="note"');
	expect(created).not.toContain('name="notes"');
	const edited = renderForm({ contact, canEditLockedFields: true });
	expect(edited).not.toContain('name="note"');
	expect(edited).not.toContain('name="notes"');
});

function documentInputOf(body: string): string {
	return body.match(/<input[^>]*name="document_id"[^>]*>/)?.[0] ?? '';
}

test('«Cédula o NIT» is optional: blank, a new contact gets an automatic one', () => {
	for (const canEditLockedFields of [true, false]) {
		const body = renderForm({ contact: null, canEditLockedFields });
		expect(documentInputOf(body)).not.toContain('required');
		expect(body).toContain('Si lo dejas vacío, se guarda uno automático.');
	}
});

test('a contact with an automatic document keeps it when the field is left blank', () => {
	const automatic = { ...contact, documentId: '@7K2M9QXA', hasAutoDocument: true };
	const body = renderForm({ contact: automatic, canEditLockedFields: true });
	expect(documentInputOf(body)).not.toContain('value="@7K2M9QXA"');
	expect(body).toContain('Tiene uno automático, @7K2M9QXA: si lo dejas vacío, lo conserva.');
	expect(body).not.toContain('para guardar');
});

test('a NIT reads with its dígito de verificación, locked to Sales once it has one', () => {
	const company = { ...contact, documentId: '811022351-7' };
	expect(renderForm({ contact: company, canEditLockedFields: true })).toContain(
		'value="811.022.351-7"'
	);
	const body = renderForm({ contact: company, canEditLockedFields: false });
	expect(body).toContain('811.022.351-7');
	expect(body).toContain('Solo Gerente o Administrador lo cambian');
	expect(body).toContain('type="hidden" name="document_id" value="811022351-7"');
});

test('Sales may add the dígito de verificación to a saved number, never change the number', () => {
	const company = { ...contact, documentId: '811022351' };
	const body = renderForm({ contact: company, canEditLockedFields: false });
	expect(documentInputOf(body)).toContain('value="811.022.351"');
	expect(documentInputOf(body)).not.toContain('type="hidden"');
	expect(body).toContain(
		'Puedes agregarle el dígito de verificación del NIT; solo Gerente o Administrador cambian el número.'
	);
});

const matches = [
	{ id: 7, fullName: 'Luz Marina Restrepo' },
	{ id: 9, fullName: 'Luz Restrepo Arango' }
];
const AFTER = 'Si es el mismo cliente, ábrelo y edítalo en vez de crear otro.';

test('«Nombre» warns of the contacts with a similar name, each a link opening in the same tab', () => {
	const body = render(NameField, { props: { value: 'Luz Restrepo', matches } }).body;
	expect(body).toContain('Ya hay contactos con un nombre parecido:');
	expect(body).toMatch(/<a[^>]*href="\/contactos\/7"[^>]*>Luz Marina Restrepo<\/a>/);
	expect(body).not.toContain('target="_blank"');
	expect(body).toMatch(/<a[^>]*href="\/contactos\/9"[^>]*>Luz Restrepo Arango<\/a>/);
	expect(body).toContain(AFTER);
});

test('«Teléfono» warns of the contacts with that phone, in place of its hint', () => {
	const hint = 'Si es de otro país, escríbelo con + y el indicativo: +13055550142.';
	const warned = render(PhoneField, { props: { value: '310 442 8890', hint, matches } }).body;
	expect(warned).toContain('Este teléfono ya lo tiene:');
	expect(warned).toMatch(/<a[^>]*href="\/contactos\/7"/);
	expect(warned).not.toContain('target="_blank"');
	expect(warned).toContain(AFTER);
	expect(warned).not.toContain(hint);
	expect(render(PhoneField, { props: { value: '', hint } }).body).toContain(hint);
});

test('ContactMatches with a single match: «Otro contacto ya tiene este usuario:», its link, the advice', () => {
	const body = render(ContactMatches, {
		props: { heading: 'Otro contacto ya tiene este usuario:', matches: [matches[0]] }
	}).body;
	expect(body).toMatch(
		/Otro contacto ya tiene este usuario:[\s\S]*<a[^>]*href="\/contactos\/7"[^>]*>Luz Marina Restrepo<\/a>[\s\S]*Si es el mismo cliente/
	);
	expect(body).not.toContain('target="_blank"');
});

test('ContactMatches off a create form, as on an edit screen, leaves out the advice', () => {
	const body = render(ContactMatches, {
		props: {
			heading: 'Otro contacto ya tiene este usuario:',
			matches: [matches[0]],
			creating: false
		}
	}).body;
	expect(body).toMatch(/<a[^>]*href="\/contactos\/7"[^>]*>Luz Marina Restrepo<\/a>/);
	expect(body).not.toContain(AFTER);
});

test('a field that does not check, as on an edit screen, never warns', () => {
	const props = { value: 'x', matches, checksSimilar: false };
	expect(render(NameField, { props }).body).not.toContain(AFTER);
	expect(render(PhoneField, { props }).body).not.toContain(AFTER);
});

test("a new contact's «Nombre» and «Teléfono» post as before", () => {
	const body = renderForm({ contact, canEditLockedFields: true });
	expect(body).toMatch(/<input[^>]*name="full_name"[^>]*value="Carlos Ruiz"/);
	expect(body).toMatch(/<input[^>]*name="phone"[^>]*value="310 442 8890"/);
	expect(body).not.toContain(AFTER);
});

test('an employed contact reads name, phone and WhatsApp locked for Sales, open for the manager', () => {
	const employed = { ...contact, isEmployee: true, isEmployed: true };
	const locked = renderForm({ contact: employed, canEditLockedFields: false });
	expect(locked).toContain('type="hidden" name="full_name" value="Carlos Ruiz"');
	expect(locked).toContain('type="hidden" name="phone"');
	expect(locked).toContain('type="hidden" name="whatsapp"');
	const open = renderForm({ contact: employed, canEditLockedFields: true });
	expect(open).not.toContain('type="hidden" name="full_name"');
	const retired = { ...employed, isEmployed: false };
	expect(renderForm({ contact: retired, canEditLockedFields: false })).not.toContain(
		'type="hidden" name="full_name"'
	);
});
