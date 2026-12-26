<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import type { LatestCuadre } from '#lib/latest-cuadre.ts';
	import { formatInteger, formatPesos } from '#lib/format.ts';
	import {
		CASH_CONCEPT_LABELS,
		FEE_SOURCE_LABELS,
		INCIDENT_OUTCOME_LABELS,
		PAYMENT_METHOD_LABELS,
		RESPONSIBLE_PARTY_LABELS
	} from '#lib/labels.ts';
	import {
		bankAccountField,
		FEE_SOURCES,
		isOrderInflow,
		type FeeSource,
		type OrderPaymentConcept
	} from '#lib/orders.ts';
	import type { ModeOffer } from '#lib/payment-offer.ts';
	import { parsePesos } from '#lib/payroll.ts';
	import type { PaymentMethod } from '#lib/server/services/cash.ts';
	import type { ActiveIncident } from '#lib/server/services/incidents.ts';
	import type { MoneyStatement } from '#lib/server/services/order-money.ts';
	import type { PaymentOptions } from '#lib/server/services/payments.ts';
	import LatestCuadreNotice from '../LatestCuadreNotice.svelte';

	type Props = {
		mode: ModeOffer;
		typed?: string;
		remaining?: string | null;
		money: MoneyStatement | null;
		isAmountLocked?: boolean;
		clientName: string;
		options: PaymentOptions;
		today: string;
		hasCashTab: boolean;
		latestCuadre: LatestCuadre | null;
		errorOf: (name: string) => string | undefined;
		activeIncidents: ActiveIncident[];
		isBlocked: boolean;
	};

	let {
		mode,
		typed = $bindable(),
		remaining = null,
		money,
		isAmountLocked = false,
		clientName,
		options,
		today,
		hasCashTab,
		latestCuadre,
		errorOf,
		activeIncidents,
		isBlocked = $bindable(false)
	}: Props = $props();

	const CASH_TAB_HINT =
		'El efectivo queda en tu cuenta de «Efectivo por entregar» hasta que lo entregues en la oficina.';
	const TRIP_LABELS = { DELIVERY: 'Entrega', PICKUP: 'Retorno' };
	const MODE_CONCEPT = {
		INSTALLMENT: 'INSTALLMENT',
		SECURITY_DEPOSIT: 'SECURITY_DEPOSIT',
		RECEIVABLE: 'INSTALLMENT',
		REFUND: 'DEPOSIT_REFUND',
		CHARGE_INCIDENT: 'DAMAGE_CHARGE'
	} as const;

	/* svelte-ignore state_referenced_locally */
	let chosenConcept = $state<OrderPaymentConcept>(mode.concepts?.[0] ?? 'INSTALLMENT');
	const concept = $derived<OrderPaymentConcept>(
		'OTHER' === mode.mode ? chosenConcept : MODE_CONCEPT[mode.mode]
	);
	/* svelte-ignore state_referenced_locally */
	let method = $state<PaymentMethod>(mode.methods[0]);
	let feeSource = $state<FeeSource>('NEW');
	/* svelte-ignore state_referenced_locally */
	let movementDate = $state(today);
	/* svelte-ignore state_referenced_locally */
	let trip = $state(options.carriers[0]?.trip ?? '');
	/* svelte-ignore state_referenced_locally */
	if (undefined === typed) {
		typed = initialAmount(mode, concept);
	}
	/* svelte-ignore state_referenced_locally */
	let lastConcept: OrderPaymentConcept = concept;

	function initialAmount(offered: ModeOffer, of: OrderPaymentConcept): string {
		const amount = offered.limit ?? money?.concepts[of]?.pending ?? 0;
		return 0 < amount ? formatInteger(amount) : '';
	}

	$effect(() => {
		if (concept !== lastConcept) {
			lastConcept = concept;
			typed = initialAmount(mode, concept);
			feeSource = 'NEW';
		}
	});

	function describeIncident(incident: ActiveIncident): string {
		const items = incident.items.map(
			(item) => `${item.qty} × ${item.name} · ${INCIDENT_OUTCOME_LABELS[item.outcome]}`
		);
		return `${items.join(', ')} · Responsable: ${RESPONSIBLE_PARTY_LABELS[incident.responsibleParty]}`;
	}

	const incidentsNotice = $derived(
		`${1 < activeIncidents.length ? 'Novedades activas' : 'Novedad activa'}: ${activeIncidents.map(describeIncident).join('; ')}.`
	);

	const amount = $derived(parsePesos(typed ?? ''));
	const isOther = $derived('OTHER' === mode.mode);
	const isCharge = $derived('CHARGE_INCIDENT' === mode.mode);
	const isFee = $derived(isOther && 'CANCELLATION_FEE' === concept);
	const isCarrier = $derived(isOther && 'CARRIER_PAYMENT' === concept);
	const isInflow = $derived(isOrderInflow(concept));
	const carrier = $derived(options.carriers.find((option) => option.trip === trip));
	const payee = $derived(isCarrier ? (carrier?.name ?? '') : clientName);
	const showsMethod = $derived(!(isCharge && 'DEPOSIT' === feeSource));
	const accountField = $derived(bankAccountField(isInflow, concept));
	const savedAccount = $derived(
		isCarrier ? (carrier?.bankAccount ?? null) : options.clientBankAccount
	);

	const hardLimitMessage = $derived(
		null !== mode.limit && amount > mode.limit ? mode.limitMessage : null
	);
	const warning = $derived.by(() => {
		if (!isOther || isFee) {
			return null;
		}
		const conceptMoney = money!.concepts[concept];
		const limit = conceptMoney.limit;
		return null !== limit && amount > limit ? conceptMoney.overLimitMessage : null;
	});
	const sources = $derived.by(() => {
		if (isCharge) {
			return mode.sources ?? [];
		}
		return isFee ? FEE_SOURCES : [];
	});
	const source = $derived.by(() => {
		if (isFee && 'NEW' !== feeSource) {
			return money!.concepts.CANCELLATION_FEE.sources[feeSource];
		}
		return isCharge && 'DEPOSIT' === feeSource
			? money!.concepts.DAMAGE_CHARGE.sources.DEPOSIT
			: null;
	});
	const overSource = $derived(null !== source && amount > source.cap ? source.message : null);

	$effect(() => {
		isBlocked = null !== hardLimitMessage || null !== overSource;
	});
</script>

<input type="hidden" name="mode" value={mode.mode} />

<div class="form-stack">
	{#if isOther}
		<Choice legend="Concepto" error={errorOf('concept')}>
			{#each mode.concepts ?? [] as option (option)}
				<Chip
					type="radio"
					name="concept"
					value={option}
					label={CASH_CONCEPT_LABELS[option]}
					checked={option === concept}
					onchange={() => (chosenConcept = option)}
				/>
			{/each}
		</Choice>
	{/if}

	{#if isCharge}
		{#if 0 < activeIncidents.length}
			<Notice tone="info">{incidentsNotice}</Notice>
		{/if}
		<Field
			label="¿Qué se cobra?"
			id="description"
			hint="Qué se cobra. Un cobro puede cubrir varias novedades."
			error={errorOf('description')}
		>
			<Textarea
				id="description"
				name="description"
				required
				aria-invalid={undefined !== errorOf('description')}
			/>
		</Field>
	{/if}

	{#if 0 < sources.length}
		<Choice
			legend="¿De dónde sale?"
			layout="stack"
			error={errorOf('fee_source')}
			hint={isCharge && 'DEPOSIT' === feeSource
				? `Se queda con parte del depósito recibido (${formatPesos(mode.retainCap ?? 0)}): el depósito baja y lo retenido pasa a ser ingreso.`
				: undefined}
		>
			{#each sources as value (value)}
				<Chip
					type="radio"
					name="fee_source"
					{value}
					label={FEE_SOURCE_LABELS[value]}
					checked={value === feeSource}
					onchange={() => (feeSource = value)}
				/>
			{/each}
		</Choice>
	{/if}

	{#if isCarrier && 1 < options.carriers.length}
		<Choice legend="¿A cuál transportador?" layout="stack" error={errorOf('trip')}>
			{#each options.carriers as option (option.trip)}
				<Chip
					type="radio"
					name="trip"
					value={option.trip}
					label="{TRIP_LABELS[option.trip]} · {option.name}"
					checked={option.trip === trip}
					onchange={() => (trip = option.trip)}
				/>
			{/each}
		</Choice>
	{/if}

	{#if showsMethod}
		<Choice
			legend="Método"
			error={errorOf('payment_method')}
			hint={hasCashTab && 'CASH' === method ? CASH_TAB_HINT : undefined}
		>
			{#each mode.methods as value (value)}
				<Chip
					type="radio"
					name="payment_method"
					{value}
					label={PAYMENT_METHOD_LABELS[value]}
					checked={value === method}
					onchange={() => (method = value)}
				/>
			{/each}
		</Choice>

		{#if 'OTHER' === method}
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

		{#if 'TRANSFER' === method}
			<Field
				label={accountField.label}
				id="bank_account"
				hint={!isInflow && null !== savedAccount
					? 'La cuenta guardada; puedes cambiarla.'
					: undefined}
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
	{/if}

	{#if isCarrier}
		{#key trip}
			<Field label="Pagado a" id="payee" error={errorOf('payee')}>
				<Input
					id="payee"
					name="payee"
					value={payee}
					required
					aria-invalid={undefined !== errorOf('payee')}
				/>
			</Field>
		{/key}
	{/if}

	<div class="field-row">
		<Field
			label="Valor"
			id="amount"
			error={hardLimitMessage ?? errorOf('amount')}
			hint={isAmountLocked ? 'La cuenta de cobro se paga completa.' : undefined}
		>
			<Input
				id="amount"
				name="amount"
				inputmode="numeric"
				placeholder="$0"
				required
				readonly={isAmountLocked}
				aria-invalid={null !== hardLimitMessage || undefined !== errorOf('amount')}
				bind:value={typed}
			/>
		</Field>
		<Field label="Fecha" id="movement_date" error={errorOf('movement_date')}>
			<Input
				id="movement_date"
				name="movement_date"
				type="date"
				max={mode.isFutureDateAllowed ? undefined : today}
				bind:value={movementDate}
				required
				aria-invalid={undefined !== errorOf('movement_date')}
			/>
		</Field>
	</div>
	{#if null !== remaining}
		<p class="meta">{remaining}</p>
	{/if}
	{#if showsMethod && 'CASH' === method}
		<LatestCuadreNotice line={latestCuadre} date={movementDate} />
	{/if}
	{#if overSource}
		<Notice tone="warning">{overSource}</Notice>
	{:else if warning}
		<Notice tone="warning">⚠ {warning} Puedes continuar igual.</Notice>
	{/if}

	<Field
		label="Nota (opcional)"
		id="notes"
		hint="La ve todo el equipo, nunca el cliente."
		error={errorOf('notes')}
	>
		<Textarea id="notes" name="notes" />
	</Field>
</div>

<style>
	.field-row {
		display: flex;
		gap: var(--control-gap);
	}
</style>
