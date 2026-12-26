<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import {
		formatBalance,
		formatInteger,
		formatPesos,
		formatReceiptNumber,
		formatSignedPesos
	} from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import { parsePesos } from '#lib/payroll.ts';
	import type { CashConcept, MovementDetail } from '#lib/server/services/cash.ts';
	import type { ActionData, PageData } from './$types';

	type Props = {
		data: Extract<PageData, { people: unknown }>;
		form: ActionData;
	};

	let { data, form }: Props = $props();

	const EXPENSE_CONCEPTS: CashConcept[] = [
		'TRANSPORT_EXPENSE',
		'SUPPLIES_EXPENSE',
		'RENT',
		'OTHER_EXPENSE'
	];
	const STANDALONE_CONCEPTS: CashConcept[] = ['OTHER_INCOME', ...EXPENSE_CONCEPTS];

	const original = $derived(data.original);

	let entered = $state<FormData | null>(null);
	const typed = (name: string, initial: string) => String(entered?.get(name) ?? initial);
	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;

	const lockedDirection = $derived(original ? oppositeDirection(original.amount) : null);
	const direction = $derived(lockedDirection ?? typed('direction', ''));
	const isInflow = $derived('IN' === direction);
	const isOutflow = $derived('OUT' === direction);
	const method = $derived(typed('payment_method', original?.method ?? 'CASH'));
	const isConceptPicked = $derived(null === original && isOutflow);
	const conceptKey = $derived<CashConcept>(
		original?.concept ??
			(isInflow ? 'OTHER_INCOME' : (typed('concept', 'OTHER_EXPENSE') as CashConcept))
	);
	const concept = $derived(CASH_CONCEPT_LABELS[conceptKey]);
	const isStandalone = $derived(STANDALONE_CONCEPTS.includes(conceptKey));
	const party = $derived(original?.employeeName ?? original?.payee ?? '');
	const amount = $derived(
		original ? Math.abs(original.paymentTotal) : parsePesos(typed('amount', ''))
	);
	const isPaidByShown = $derived(isConceptPicked && 'CASH' === method);
	const payer = $derived(
		isPaidByShown
			? data.people.find(
					({ employeeId }) => String(employeeId) === typed('paid_by_employee_id', '')
				)
			: undefined
	);
	const methodLabel = $derived(
		'OTHER' === method
			? typed('other_method', '') || PAYMENT_METHOD_LABELS.OTHER
			: PAYMENT_METHOD_LABELS[method as keyof typeof PAYMENT_METHOD_LABELS]
	);

	function personOption({ name, balance }: (typeof data.people)[number]): string {
		return [name, `tiene ${formatBalance(balance)}`].join(' · ');
	}

	function oppositeDirection(amount: number): 'IN' | 'OUT' {
		return amount < 0 ? 'IN' : 'OUT';
	}

	function receiptName({ amount, receiptNumber }: MovementDetail): string {
		const title = 0 < amount ? 'recibo de caja' : 'comprobante de egreso';
		return `${title} # ${formatReceiptNumber(receiptNumber)}`;
	}

	function correctionNote(detail: MovementDetail): string {
		const week = null === detail.weekNumber ? '' : ` · semana ${detail.weekNumber}`;
		return [
			`Corrige el ${receiptName(detail)}`,
			`${CASH_CONCEPT_LABELS[detail.concept]}${week}`,
			detail.description ?? party,
			formatSignedPesos(detail.amount)
		].join(' · ');
	}

	const DIRECTION_TEXT: Record<string, { document: string; payee: string }> = {
		IN: { document: 'recibo de caja', payee: 'Recibido de' },
		OUT: { document: 'comprobante de egreso', payee: 'Pagado a' },
		'': { document: 'recibo de caja o comprobante de egreso', payee: 'Pagado a / Recibido de' }
	};

	const DIRECTION_OPTIONS = [
		['IN', 'Entrada'],
		['OUT', 'Salida']
	] as const;
	const METHOD_OPTIONS = Object.entries(PAYMENT_METHOD_LABELS);

	let isConfirmOpen = $state(false);

	function askToConfirm() {
		isConfirmOpen = true;
	}

	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			isConfirmOpen = false;
		};
	};
</script>

<svelte:head>
	<title>
		{original ? 'Registrar movimiento contrario' : 'Registrar movimiento'} · Banquetes Consuelo C
	</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title={original ? 'Movimiento' : 'Registrar movimiento'} backHref={data.volver} />
	{/snippet}

	<UnsavedChangesGuard form="movement" />

	<form
		id="movement"
		class="movement"
		method="POST"
		novalidate
		use:enhance={withBannerScroll(keepValues)}
		oninput={(event) => (entered = new FormData(event.currentTarget))}
	>
		<FormBanner message={errors.banner} />
		{#if original}
			<div class="movement__correction">
				<Notice tone="info">{correctionNote(original)}</Notice>
			</div>
		{/if}
		<div class="form-stack">
			<Choice
				legend="Tipo"
				error={errorOf('direction')}
				hint={'' === direction || isConceptPicked
					? undefined
					: `Concepto: ${concept}${original ? ' · el tipo es el contrario del original' : ''}`}
			>
				{#each DIRECTION_OPTIONS as [value, label] (value)}
					<Chip
						type="radio"
						name="direction"
						{value}
						{label}
						checked={value === direction}
						disabled={null !== lockedDirection && value !== lockedDirection}
					/>
				{/each}
			</Choice>

			{#if isConceptPicked}
				<Field label="Concepto" id="concept" error={errorOf('concept')}>
					<Select
						id="concept"
						name="concept"
						value={conceptKey}
						aria-invalid={undefined !== errorOf('concept')}
					>
						{#each EXPENSE_CONCEPTS as value (value)}
							<option {value}>{CASH_CONCEPT_LABELS[value]}</option>
						{/each}
					</Select>
				</Field>
			{/if}

			{#if isStandalone}
				<Field
					label="Descripción"
					id="description"
					hint="Se imprime como «Concepto» en el {DIRECTION_TEXT[direction].document}."
					error={errorOf('description')}
				>
					<Input
						id="description"
						name="description"
						placeholder="Ej. Compra de jabón y desinfectante"
						value={original ? `Corrige el ${receiptName(original)}` : undefined}
						required
						aria-invalid={undefined !== errorOf('description')}
					/>
				</Field>

				<Field label={DIRECTION_TEXT[direction].payee} id="payee" error={errorOf('payee')}>
					<Input
						id="payee"
						name="payee"
						placeholder="Ej. Almacén Éxito Laureles"
						value={original?.payee ?? undefined}
						required
						aria-invalid={undefined !== errorOf('payee')}
					/>
				</Field>
			{/if}

			<Choice legend="Método" error={errorOf('payment_method')}>
				{#each METHOD_OPTIONS as [value, label] (value)}
					<Chip type="radio" name="payment_method" {value} {label} checked={value === method} />
				{/each}
			</Choice>

			{#if isPaidByShown}
				<Field
					label="Pagado por"
					id="paid_by_employee_id"
					hint="Si un empleado lo pagó con el efectivo que tiene, el gasto se descuenta de su «Efectivo por entregar». «La caja»: salió del cajón."
					error={errorOf('paid_by_employee_id')}
				>
					<Select
						id="paid_by_employee_id"
						name="paid_by_employee_id"
						value={payer ? String(payer.employeeId) : ''}
						aria-invalid={undefined !== errorOf('paid_by_employee_id')}
					>
						<option value="">La caja</option>
						{#each data.people as person (person.employeeId)}
							<option value={String(person.employeeId)}>{personOption(person)}</option>
						{/each}
					</Select>
				</Field>
			{/if}

			{#if 'OTHER' === method}
				<Field label="¿Cuál medio de pago?" id="other_method" error={errorOf('other_method')}>
					<Input
						id="other_method"
						name="other_method"
						placeholder="Intercambio o por definir"
						value={original?.otherMethod ?? undefined}
						required
						aria-invalid={undefined !== errorOf('other_method')}
					/>
				</Field>
			{/if}

			{#if 'TRANSFER' === method && '' !== direction}
				<Field
					label={isInflow ? 'Información bancaria (opcional)' : 'Cuenta de destino'}
					id="bank_account"
					hint={isInflow ? 'Y la cuenta, si la sabes.' : undefined}
					error={errorOf('bank_account')}
				>
					<Input
						id="bank_account"
						name="bank_account"
						placeholder="Ej. Bancolombia ahorros 123-456789-01"
						required={!isInflow}
						aria-invalid={undefined !== errorOf('bank_account')}
					/>
				</Field>
			{/if}

			<div class="field-row">
				{#if original}
					<Field
						label="Valor"
						id="amount"
						hint={null === original.receivableId
							? 'El del movimiento original.'
							: `El del pago completo de la cuenta de cobro Nº ${original.receivableId}.`}
					>
						<Input id="amount" value={formatInteger(amount)} readonly />
					</Field>
				{:else}
					<Field label="Valor" id="amount" error={errorOf('amount')}>
						<Input
							id="amount"
							name="amount"
							inputmode="numeric"
							placeholder="$0"
							required
							aria-invalid={undefined !== errorOf('amount')}
						/>
					</Field>
				{/if}
				<Field label="Fecha" id="movement_date" error={errorOf('movement_date')}>
					<Input
						id="movement_date"
						name="movement_date"
						type="date"
						max={data.today}
						required
						aria-invalid={undefined !== errorOf('movement_date')}
					/>
				</Field>
			</div>
		</div>

		<div class="screen__action">
			<Button href={data.volver} variant="secondary">Cancelar</Button>
			<Button type="button" onclick={askToConfirm}>Guardar movimiento</Button>
		</div>
	</form>

	<Modal bind:open={isConfirmOpen} title="Confirmar movimiento" body={confirmation}>
		<p class="movement__question">¿Está seguro de que desea registrar este movimiento?</p>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isConfirmOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="movement" size="md">Confirmar</Button>
		{/snippet}
	</Modal>
</Screen>

{#snippet confirmation()}
	{concept} de <b>{formatPesos(amount)}</b> usando <b>{methodLabel}</b>
	{isInflow ? 'de' : 'a'} <b>{typed('payee', party)}</b>{#if payer}, pagado por <b>{payer.name}</b> con
		su efectivo por entregar{/if}. Este movimiento
	<b>no se puede corregir</b>: para corregirlo se registra un movimiento contrario.
{/snippet}

<style>
	.movement__correction {
		margin-bottom: var(--field-gap);
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.movement__question {
		margin: 0;
	}
</style>
