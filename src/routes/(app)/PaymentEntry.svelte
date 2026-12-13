<script lang="ts">
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import Input from '$lib/components/Input.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { formatInteger, formatPesos } from '$lib/format';
	import {
		CASH_CONCEPT_LABELS,
		FEE_SOURCE_LABELS,
		INCIDENT_OUTCOME_LABELS,
		PAYMENT_METHOD_LABELS,
		RESPONSIBLE_PARTY_LABELS
	} from '$lib/labels';
	import {
		DAMAGE_CHARGE_SOURCES,
		FEE_SOURCES,
		bankAccountField,
		isOrderInflow,
		RETAINED_FROM_DEPOSIT,
		type FeeSource,
		type OrderPaymentConcept
	} from '$lib/orders';
	import { parsePesos } from '$lib/payroll';
	import type { PaymentMethod } from '$lib/server/services/cash';
	import type { ActiveIncident } from '$lib/server/services/incidents';
	import type { MoneySource, MoneyStatement } from '$lib/server/services/order-money';
	import type { PayableCarrier } from '$lib/server/services/payments';

	type Props = {
		lead: string;
		conceptNote?: string;
		closeHref: string;
		concepts: readonly OrderPaymentConcept[];
		methods?: readonly PaymentMethod[];
		initialMethod?: PaymentMethod;
		methodHintOf?: (method: PaymentMethod) => string | undefined;
		notice?: string;
		isOffline?: boolean;
		notesPlaceholder?: string;
		clientName: string;
		clientBankAccount?: string | null;
		carriers?: PayableCarrier[];
		today: string;
		form: { message?: string; errors?: Record<string, string> } | null | undefined;
		money: Partial<MoneyStatement['concepts']>;
		amountLockNoteOf?: (concept: OrderPaymentConcept) => string | undefined;
		activeIncidents?: ActiveIncident[];
	};

	let {
		lead,
		conceptNote,
		closeHref,
		concepts,
		methods = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[],
		initialMethod = 'CASH',
		methodHintOf,
		notice,
		isOffline = false,
		notesPlaceholder,
		clientName,
		clientBankAccount = null,
		carriers = [],
		today,
		form,
		money,
		amountLockNoteOf,
		activeIncidents = []
	}: Props = $props();

	let entered = $state<FormData | null>(null);
	const typed = (name: string, initial: string) => String(entered?.get(name) ?? initial);
	const errorOf = (name: string): string | undefined => form?.errors?.[name];

	const concept = $derived(typed('concept', concepts[0]) as OrderPaymentConcept);
	const isInflow = $derived(isOrderInflow(concept));
	const isCarrierPayment = $derived('CARRIER_PAYMENT' === concept);
	const isFee = $derived('CANCELLATION_FEE' === concept);
	const isDamageCharge = $derived('DAMAGE_CHARGE' === concept);
	const feeSource = $derived(typed('fee_source', 'NEW') as FeeSource);
	const isRetained = $derived(isDamageCharge && 'DEPOSIT' === feeSource);
	const sources: readonly FeeSource[] = $derived(
		isDamageCharge ? DAMAGE_CHARGE_SOURCES : FEE_SOURCES
	);
	const method = $derived(typed('payment_method', initialMethod) as PaymentMethod);
	const amountLockNote = $derived(amountLockNoteOf?.(concept));
	const trip = $derived(typed('trip', carriers[0]?.trip ?? ''));
	const carrier = $derived(carriers.find((option) => option.trip === trip) ?? carriers[0]);
	const payee = $derived(isCarrierPayment ? typed('payee', carrier.name) : clientName);
	const amount = $derived(parsePesos(typed('amount', '')));
	const conceptMoney = $derived(money[concept]);
	const pending = $derived(conceptMoney?.pending ?? 0);
	const limit = $derived(conceptMoney?.limit ?? null);
	const overLimitMessage = $derived(
		null !== limit && amount > limit ? (conceptMoney?.overLimitMessage ?? null) : null
	);
	const isDepositReturn = $derived('DEPOSIT_REFUND' === concept);
	const overHeldMessage = $derived(isDepositReturn ? overLimitMessage : null);
	const warning = $derived(isDepositReturn ? null : overLimitMessage);
	const depositKept = $derived(money.DAMAGE_CHARGE?.sources.DEPOSIT.cap ?? 0);
	const source = $derived.by((): MoneySource | undefined => {
		if (isFee) {
			return 'NEW' === feeSource ? undefined : money.CANCELLATION_FEE?.sources[feeSource];
		}
		return isRetained ? money.DAMAGE_CHARGE?.sources.DEPOSIT : undefined;
	});
	const overSource = $derived(undefined !== source && amount > source.cap ? source.message : null);

	function describeIncident(incident: ActiveIncident): string {
		const items = incident.items.map(
			(item) => `${item.qty} × ${item.name} · ${INCIDENT_OUTCOME_LABELS[item.outcome]}`
		);
		return `${items.join(', ')} · Responsable: ${RESPONSIBLE_PARTY_LABELS[incident.responsibleParty]}`;
	}

	const incidentsNotice = $derived(
		`${1 < activeIncidents.length ? 'Novedades activas' : 'Novedad activa'}: ${activeIncidents.map(describeIncident).join('; ')}.`
	);

	const savedAccount = $derived(isCarrierPayment ? carrier.bankAccount : clientBankAccount);
	const accountField = $derived(bankAccountField(isInflow, concept));
	const accountHint = $derived.by(() => {
		if (isInflow) {
			return 'Y la cuenta, si la sabes.';
		}
		const saved =
			null === savedAccount
				? ''
				: `La cuenta guardada de ${isCarrierPayment ? carrier.name : clientName}; puedes cambiarla.`;
		return (
			[accountField.isRequired ? 'Obligatoria.' : '', saved].filter(Boolean).join(' ') || undefined
		);
	});

	const methodOptions = $derived(methods.map((value) => [value, PAYMENT_METHOD_LABELS[value]]));
	const TRIP_LABELS = { DELIVERY: 'Entrega', PICKUP: 'Retorno' };

	const methodLabel = $derived.by(() => {
		if (isRetained) {
			return RETAINED_FROM_DEPOSIT;
		}
		return 'OTHER' === method
			? typed('other_method', '') || PAYMENT_METHOD_LABELS.OTHER
			: PAYMENT_METHOD_LABELS[method];
	});

	let isConfirmOpen = $state(false);

	function askToConfirm(event: MouseEvent) {
		const paymentForm = (event.currentTarget as HTMLButtonElement).form;
		if (paymentForm?.reportValidity()) {
			entered = new FormData(paymentForm);
			isConfirmOpen = true;
		}
	}

	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			isConfirmOpen = false;
		};
	};
</script>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Registrar pago">
			<IconButton icon="close" label="Cerrar" href={closeHref} />
		</ScreenHeader>
	{/snippet}

	<UnsavedChangesGuard form="payment" />

	<form
		id="payment"
		class="payment"
		method="POST"
		use:enhance={keepValues}
		oninput={(event) => (entered = new FormData(event.currentTarget))}
	>
		<p class="meta payment__lead">{lead}</p>
		<div class="form-stack">
			<Choice legend="Concepto" layout={1 < concepts.length ? 'scroll' : 'grid'} hint={conceptNote}>
				{#each concepts as option (option)}
					<Chip
						type="radio"
						name="concept"
						value={option}
						label={CASH_CONCEPT_LABELS[option]}
						checked={option === concept}
					/>
				{/each}
			</Choice>
			{#if notice}
				<Notice tone="info">{notice}</Notice>
			{/if}
			{#if isDamageCharge && 0 < activeIncidents.length}
				<Notice tone="info">{incidentsNotice}</Notice>
			{/if}

			{#if isFee || isDamageCharge}
				<Choice
					legend="¿De dónde sale?"
					layout="stack"
					hint={isRetained
						? `Se queda con parte del depósito recibido (${formatPesos(depositKept)}): el depósito baja y lo retenido pasa a ser ingreso.`
						: undefined}
				>
					{#each sources as value (value)}
						<Chip
							type="radio"
							name="fee_source"
							{value}
							label={FEE_SOURCE_LABELS[value]}
							checked={value === feeSource}
						/>
					{/each}
				</Choice>
			{/if}

			{#if isCarrierPayment && 1 < carriers.length}
				<Choice legend="¿A cuál transportador?" layout="stack">
					{#each carriers as option (option.trip)}
						<Chip
							type="radio"
							name="trip"
							value={option.trip}
							label="{TRIP_LABELS[option.trip]} · {option.name}"
							checked={option.trip === trip}
						/>
					{/each}
				</Choice>
			{/if}

			{#if !isRetained}
				<Choice legend="Método" hint={methodHintOf?.(method)}>
					{#each methodOptions as [value, label] (value)}
						<Chip type="radio" name="payment_method" {value} {label} checked={value === method} />
					{/each}
				</Choice>
			{/if}

			{#if 'OTHER' === method && !isRetained}
				<Field label="¿Cuál medio de pago?" id="other_method" error={errorOf('other_method')}>
					<Input
						id="other_method"
						name="other_method"
						placeholder="Intercambio o por definir"
						required
						aria-invalid={undefined !== errorOf('other_method')}
					/>
				</Field>
			{/if}

			{#if isCarrierPayment}
				<Field label="Pagado a" id="payee" error={errorOf('payee')}>
					<Input id="payee" name="payee" value={carrier.name} required />
				</Field>
			{/if}

			{#if 'TRANSFER' === method && !isRetained}
				<Field
					label={accountField.label}
					id="bank_account"
					hint={accountHint}
					error={errorOf('bank_account')}
				>
					<Input
						id="bank_account"
						name="bank_account"
						placeholder="Ej. Bancolombia ahorros 123-456789-01"
						value={isInflow ? undefined : (savedAccount ?? undefined)}
						required={accountField.isRequired}
						aria-invalid={undefined !== errorOf('bank_account')}
					/>
				</Field>
			{/if}

			{#if isDamageCharge}
				<Field
					label="Descripción"
					id="description"
					hint="Qué se cobra. Un cobro puede cubrir varias novedades."
					error={errorOf('description')}
				>
					<Input
						id="description"
						name="description"
						required
						aria-invalid={undefined !== errorOf('description')}
					/>
				</Field>
			{/if}

			<div class="field-row">
				<Field
					label="Valor"
					id="amount"
					hint={amountLockNote}
					error={overHeldMessage ?? errorOf('amount')}
				>
					<Input
						id="amount"
						name="amount"
						inputmode="numeric"
						placeholder="$0"
						value={0 < pending ? formatInteger(pending) : ''}
						readonly={undefined !== amountLockNote}
						required
						aria-invalid={null !== overHeldMessage || undefined !== errorOf('amount')}
					/>
				</Field>
				<Field label="Fecha" id="movement_date" error={errorOf('movement_date')}>
					<Input
						id="movement_date"
						name="movement_date"
						type="date"
						max={today}
						required
						aria-invalid={undefined !== errorOf('movement_date')}
					/>
				</Field>
			</div>
			{#if overSource}
				<Notice tone="warning">{overSource}</Notice>
			{/if}

			<Field label="Nota (opcional)" id="notes" hint="La ve todo el equipo, nunca el cliente.">
				<Input id="notes" name="notes" placeholder={notesPlaceholder} />
			</Field>
		</div>

		{#if isOffline}
			<div class="payment__notice">
				<Notice tone="error">Sin conexión. Registra el pago cuando tengas señal.</Notice>
			</div>
		{:else if form?.message}
			<div class="payment__notice">
				<Notice tone="error">{form.message}</Notice>
			</div>
		{/if}

		<div class="screen__action">
			<Button
				type="button"
				disabled={isOffline || null !== overSource || null !== overHeldMessage}
				onclick={askToConfirm}
			>
				Guardar pago
			</Button>
		</div>
	</form>
</Screen>

<Modal
	bind:open={isConfirmOpen}
	title="Confirmar pago"
	body="Los pagos no se pueden corregir después."
>
	<ul class="detail-list">
		<li class="detail-list__row--plain">
			<span>Concepto</span><span>{CASH_CONCEPT_LABELS[concept]}</span>
		</li>
		{#if isFee || isDamageCharge}
			<li class="detail-list__row--plain">
				<span>De dónde sale</span><span>{FEE_SOURCE_LABELS[feeSource]}</span>
			</li>
		{/if}
		<li><span>Valor</span><span>{formatPesos(amount)}</span></li>
		<li class="detail-list__row--plain"><span>Método</span><span>{methodLabel}</span></li>
		<li class="detail-list__row--plain">
			<span>{isInflow ? 'Recibido de' : 'Pagado a'}</span><span>{payee}</span>
		</li>
	</ul>
	{#if warning}
		<div class="payment__notice">
			<Notice tone="warning">⚠ {warning} Puedes continuar igual.</Notice>
		</div>
	{/if}
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (isConfirmOpen = false)}>
			Cancelar
		</Button>
		<Button type="submit" form="payment" size="md" disabled={isOffline}>Confirmar</Button>
	{/snippet}
</Modal>

<style>
	.payment__lead {
		margin: 0 0 var(--space-8);
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.payment__notice {
		margin-top: var(--space-8);
	}
</style>
