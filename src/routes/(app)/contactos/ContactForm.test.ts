import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import type { ContactLabel } from '$lib/contact-labels';
import type { Contact } from '$lib/server/services/contacts';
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
	isEmployee: false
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
