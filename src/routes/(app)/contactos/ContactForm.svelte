<script lang="ts">
	import Badge from '$lib/components/Badge.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { BANNED, labelNames, type ContactLabel } from '$lib/contact-labels';
	import { formatIdNumber } from '$lib/format';
	import { formatPhone, normalizePhone } from '$lib/phone';
	import type { Contact } from '$lib/server/services/contacts';
	import { formatWhatsapp } from '$lib/whatsapp';
	import WhatsappField from '../WhatsappField.svelte';

	// A failed save: its message, each field's error, what was typed.
	type Submitted = {
		message: string;
		errors: Record<string, string>;
		values: Record<string, unknown>;
	};

	interface Props {
		/** Null for a new contact. */
		contact: Contact | null;
		canEditLockedFields: boolean;
		/** Every etiqueta, A–Z. */
		labels: ContactLabel[];
		form: Submitted | null | undefined;
		/** The screen's action it posts to, when the screen has more than one. */
		action?: string;
	}

	let { contact, canEditLockedFields, labels, form, action }: Props = $props();

	// After a failed save the fields come back with what was typed.
	const value = (name: string, saved: string | null | undefined) =>
		String(form?.values[name] ?? saved ?? '');
	const errorOf = (name: string): string | undefined => form?.errors[name];
	// Errors come keyed by their whole path: one etiqueta's (`labels.0`) marks the whole field.
	const labelsError = $derived(
		errorOf('labels') ??
			Object.entries(form?.errors ?? {}).find(([path]) => path.startsWith('labels.'))?.[1]
	);

	// Shown with its `@`, as every username is; typing overrides it until the next load.
	let whatsapp = $derived(
		value('whatsapp', contact?.whatsapp ? formatWhatsapp(contact.whatsapp) : null)
	);

	const chosen: string[] = $derived(
		Array.isArray(form?.values.labels) ? form.values.labels : (contact?.labels ?? [])
	);
	// Filled down each column, A–Z: as many rows as the longest column holds.
	const labelRows = $derived({
		phone: Math.ceil(labels.length / 2),
		desktop: Math.ceil(labels.length / 3)
	});

	// For Sales, a set account is the manager's to change, and so is a real ID number: it's the
	// contact's key. A locked field still posts its saved value: the service rejects a save that
	// changes it.
	const isAccountLocked = $derived(!canEditLockedFields && null !== (contact?.bankAccount ?? null));
	const hasRealDocument = $derived(null !== contact && !contact.hasAutoDocument);
	// A number still without a dígito de verificación: adding it, Sales doesn't change the number.
	const canTakeCheckDigit = $derived(hasRealDocument && /^\d+$/.test(contact?.documentId ?? ''));
	const isDocumentLocked = $derived(!canEditLockedFields && hasRealDocument && !canTakeCheckDigit);
	const isOnlyCheckDigitOpen = $derived(!canEditLockedFields && canTakeCheckDigit);
	const shownDocument = $derived(
		hasRealDocument ? formatIdNumber(contact?.documentId ?? '') : null
	);

	// What Sales fills in once stays: the hint says so before it's saved.
	const ONCE = 'Cuando la guardes, solo Gerente o Administrador la cambian.';
	// An automatic one isn't shown in the field: left blank, the service keeps it or makes one up.
	const documentHint = $derived.by(() => {
		if (isDocumentLocked) {
			return lockedHint;
		}
		if (isOnlyCheckDigitOpen) {
			return 'Puedes agregarle el dígito de verificación del NIT; solo Gerente o Administrador cambian el número.';
		}
		const hint = documentBlankHint();
		return canEditLockedFields ? hint || undefined : `${hint} ${ONCE}`.trim();
	});

	// A real one is never blanked, so its field has no hint of its own.
	function documentBlankHint(): string {
		if (null === contact) {
			return 'Si lo dejas vacío, se guarda uno automático.';
		}
		return contact.hasAutoDocument
			? `Tiene uno automático, ${contact.documentId}: si lo dejas vacío, lo conserva.`
			: '';
	}
	const accountHint = $derived.by(() => {
		if (isAccountLocked) {
			return lockedHint;
		}
		const hint = 'Para devoluciones al cliente.';
		return canEditLockedFields ? hint : `${hint} ${ONCE}`;
	});

	// A Colombian number reads «310 442 8890» once typed; anything not valid stays as typed.
	function tidyPhone(event: FocusEvent & { currentTarget: HTMLInputElement }) {
		const phone = normalizePhone(event.currentTarget.value);
		if (null !== phone) {
			event.currentTarget.value = formatPhone(phone);
		}
	}
</script>

<UnsavedChangesGuard form="contact" />

{#if contact?.isEmployee}
	<div class="employee">
		<Badge tone="info">Empleado</Badge>
		<span class="meta">Su salario y su cuenta para nómina están en Personal.</span>
	</div>
{/if}

<!-- The submit button sits in the screen's action bar and reaches this form through its `form` attribute. -->
<form id="contact" class="form-stack" method="POST" {action}>
	<Field label="Nombre" id="full_name" error={errorOf('full_name')}>
		<Input
			id="full_name"
			name="full_name"
			value={value('full_name', contact?.fullName)}
			placeholder="Ej. Luz Marina Restrepo"
			aria-invalid={undefined !== errorOf('full_name')}
			required
		/>
	</Field>
	<Field label="Cédula o NIT" id="document_id" hint={documentHint} error={errorOf('document_id')}>
		{#if isDocumentLocked}
			{@render locked('document_id', shownDocument ?? '')}
			<input type="hidden" name="document_id" value={contact?.documentId} />
		{:else}
			<Input
				id="document_id"
				name="document_id"
				value={value('document_id', shownDocument)}
				placeholder="Ej. C.C. 71.234.567 o NIT 900.456.123-1"
				aria-invalid={undefined !== errorOf('document_id')}
			/>
		{/if}
	</Field>
	<Field
		label="Teléfono (opcional)"
		id="phone"
		hint="Si es de otro país, escríbelo con + y el indicativo: +13055550142."
		error={errorOf('phone')}
	>
		<Input
			id="phone"
			name="phone"
			type="tel"
			inputmode="tel"
			value={value('phone', contact && formatPhone(contact.phone))}
			placeholder="Ej. 310 442 8890"
			onblur={tidyPhone}
			aria-invalid={undefined !== errorOf('phone')}
		/>
	</Field>
	<WhatsappField bind:value={whatsapp} exceptId={contact?.id ?? null} error={errorOf('whatsapp')} />
	<Field label="Correo (opcional)" id="email" error={errorOf('email')}>
		<Input
			id="email"
			name="email"
			type="email"
			inputmode="email"
			value={value('email', contact?.email)}
			placeholder="Ej. luzmarina.r@gmail.com"
			aria-invalid={undefined !== errorOf('email')}
		/>
	</Field>
	<Field
		label="Dirección (opcional)"
		id="address_1"
		hint="La segunda línea es la que ayuda a encontrar el sitio: apartamento, conjunto o referencias."
	>
		<div class="address">
			<Input
				id="address_1"
				name="address_1"
				autocomplete="address-line1"
				value={value('address_1', contact?.address1)}
				placeholder="Ej. Cra 43A #18-95, El Poblado"
			/>
			<Input
				name="address_2"
				aria-label="Apartamento, conjunto o referencias"
				value={value('address_2', contact?.address2)}
				placeholder="Ej. Salón Social Torre Verde, piso 2"
			/>
		</div>
	</Field>
	<Field label="Cuenta bancaria (opcional)" id="bank_account" hint={accountHint}>
		{#if isAccountLocked}
			{@render locked('bank_account', contact?.bankAccount ?? '')}
			<input type="hidden" name="bank_account" value={contact?.bankAccount} />
		{:else}
			<Input
				id="bank_account"
				name="bank_account"
				placeholder="Ej. Nequi 311 908 5512, o banco, tipo, número, titular y su cédula"
				value={value('bank_account', contact?.bankAccount)}
			/>
		{/if}
	</Field>
	<Field
		label="Etiquetas"
		id="labels"
		hint={canEditLockedFields ? undefined : lockedHint}
		error={labelsError}
	>
		{#if canEditLockedFields}
			<div
				class="labels"
				id="labels"
				style:--rows-phone={labelRows.phone}
				style:--rows-desktop={labelRows.desktop}
			>
				{#each labels as { key, name } (key)}
					<Chip
						name="labels"
						value={key}
						label={name}
						tone={BANNED === key ? 'error' : undefined}
						checked={chosen.includes(key)}
					/>
				{/each}
			</div>
		{:else}
			{@render locked('labels', labelNames(chosen, labels).join(' · ') || 'Ninguna')}
			{#each chosen as key (key)}
				<input type="hidden" name="labels" value={key} />
			{/each}
		{/if}
	</Field>
	<!-- Only on a new contact: its first nota. Later ones go in through «Agregar nota». -->
	{#if null === contact}
		<Field label="Nota (opcional)" id="note" hint="La ve todo el equipo, nunca el cliente.">
			<textarea
				id="note"
				name="note"
				rows="3"
				placeholder="Ej. Llamar después de las 2:00 p.m."
				value={value('note', null)}></textarea>
		</Field>
	{/if}

	{#if form?.message}
		<Notice tone="error">{form.message}</Notice>
	{/if}
</form>

{#snippet lockedHint()}
	<span class="locked-hint"><Icon name="lock" />Solo Gerente o Administrador lo cambian</span>
{/snippet}

<!-- Read in full, only not editable: grey, ink text and a lock, never an empty-looking field. -->
{#snippet locked(id: string, text: string)}
	<div class="locked" {id} aria-readonly="true">
		<span>{text}</span>
		<Icon name="lock" />
	</div>
{/snippet}

<style>
	.employee {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		margin-bottom: var(--space-8);
	}

	.address {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}

	/* Columns, not a wrapping row, so one etiqueta is easy to find among twenty. */
	.labels {
		display: grid;
		grid-template-rows: repeat(var(--rows-phone), auto);
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-auto-flow: column;
		gap: var(--space-4);
	}

	.labels :global(.chip) {
		width: 100%;
		min-height: 44px;
		white-space: normal;
	}

	@container (width >= 1024px) {
		.labels {
			grid-template-rows: repeat(var(--rows-desktop), auto);
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	textarea,
	.locked {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	textarea {
		resize: vertical;
		outline: none;
		background: var(--surface-card);
	}

	textarea:focus-visible {
		border-color: var(--border-strong);
	}

	.locked {
		display: flex;
		gap: var(--space-5);
		align-items: flex-start;
		min-height: 48px;
		white-space: pre-line;
		background: var(--surface-subtle);
	}

	.locked > span {
		flex: 1;
		min-width: 0;
	}

	.locked :global(.icon) {
		flex: none;
		margin-top: var(--space-1);
		color: var(--text-secondary);
	}

	.locked-hint {
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
	}
</style>
