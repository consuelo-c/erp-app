<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { formatInteger, formatReceiptNumber } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import { isAccountRequired } from '$lib/orders';
	import type { PageProps } from './$types';

	// A typo fixed in place: the movement as recorded, its locked fields disabled with their reason
	// (a disabled field isn't posted, so it keeps its value). Concept, direction and link aren't the
	// form's: those are fixed with the offsetting movement.
	let { data, form }: PageProps = $props();

	const movement = $derived(data.movement);
	const locked = $derived(movement.lockedFields);
	const isInflow = $derived(0 < movement.amount);
	// A deposit going back may leave its account blank, as when it was recorded.
	const isAccountNeeded = $derived(isAccountRequired(isInflow, movement.concept));

	let typedMethod = $state<string | null>(null);
	const method = $derived(typedMethod ?? movement.method);

	const errorOf = (name: string): string | undefined => form?.errors?.[name];
	const METHOD_OPTIONS = Object.entries(PAYMENT_METHOD_LABELS);

	const receipt = $derived(
		`${isInflow ? 'Recibo de caja' : 'Comprobante de egreso'} # ${formatReceiptNumber(movement.receiptNumber)}`
	);
	const backHref = $derived(resolve('/(app)/caja/[id]', { id: String(movement.id) }));
</script>

<svelte:head>
	<title>Editar movimiento · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Editar movimiento" {backHref} />
	{/snippet}

	<UnsavedChangesGuard form="movement-edit" />

	<form id="movement-edit" method="POST">
		<div class="movement-edit__summary">
			<Notice tone="info">
				{[CASH_CONCEPT_LABELS[movement.concept], isInflow ? 'Entrada' : 'Salida', receipt].join(
					' · '
				)}
			</Notice>
		</div>
		<div class="form-stack">
			<Field label="Descripción" id="description" error={errorOf('description')}>
				<Input
					id="description"
					name="description"
					value={movement.description ?? ''}
					aria-invalid={undefined !== errorOf('description')}
				/>
			</Field>

			<Field label={isInflow ? 'Recibido de' : 'Pagado a'} id="payee" error={errorOf('payee')}>
				<Input
					id="payee"
					name="payee"
					value={movement.payee ?? ''}
					aria-invalid={undefined !== errorOf('payee')}
				/>
			</Field>

			<Choice legend="Método" hint={errorOf('payment_method') ?? locked.payment_method}>
				{#each METHOD_OPTIONS as [value, label] (value)}
					<Chip
						type="radio"
						name="payment_method"
						{value}
						{label}
						checked={value === method}
						disabled={undefined !== locked.payment_method}
						onchange={() => (typedMethod = value)}
					/>
				{/each}
			</Choice>

			{#if 'OTHER' === method}
				<Field label="¿Cuál medio de pago?" id="other_method" error={errorOf('other_method')}>
					<Input
						id="other_method"
						name="other_method"
						value={movement.otherMethod ?? ''}
						required
						disabled={undefined !== locked.payment_method}
						aria-invalid={undefined !== errorOf('other_method')}
					/>
				</Field>
			{/if}

			{#if 'TRANSFER' === method}
				<Field
					label={isAccountNeeded
						? 'Cuenta de destino'
						: `${isInflow ? 'Información bancaria' : 'Cuenta de destino'} (opcional)`}
					id="bank_account"
					error={errorOf('bank_account')}
				>
					<Input
						id="bank_account"
						name="bank_account"
						value={movement.bankAccount ?? ''}
						required={isAccountNeeded}
						disabled={undefined !== locked.payment_method}
						aria-invalid={undefined !== errorOf('bank_account')}
					/>
				</Field>
			{/if}

			<div class="field-row">
				<Field label="Valor" id="amount" hint={locked.amount} error={errorOf('amount')}>
					<Input
						id="amount"
						name="amount"
						inputmode="numeric"
						value={formatInteger(Math.abs(movement.amount))}
						required
						disabled={undefined !== locked.amount}
						aria-invalid={undefined !== errorOf('amount')}
					/>
				</Field>
				<Field
					label="Fecha"
					id="movement_date"
					hint={locked.movement_date}
					error={errorOf('movement_date')}
				>
					<Input
						id="movement_date"
						name="movement_date"
						type="date"
						max={data.today}
						value={movement.movementDate}
						required
						disabled={undefined !== locked.movement_date}
						aria-invalid={undefined !== errorOf('movement_date')}
					/>
				</Field>
			</div>

			<Field
				label="Motivo"
				id="reason"
				hint="Se guarda como nota del movimiento."
				error={errorOf('reason')}
			>
				<textarea
					id="reason"
					name="reason"
					rows="3"
					placeholder="Ej. El valor se digitó sin ceros"
					required
					aria-invalid={undefined !== errorOf('reason')}></textarea>
			</Field>
		</div>

		{#if form?.message}
			<div class="movement-edit__notice">
				<Notice tone="error">{form.message}</Notice>
			</div>
		{/if}

		<div class="screen__action">
			<Button type="submit">Guardar cambios</Button>
		</div>
	</form>
</Screen>

<style>
	.movement-edit__summary {
		margin-bottom: var(--field-gap);
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.movement-edit__notice {
		margin-top: var(--space-8);
	}
</style>
