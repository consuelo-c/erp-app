<script lang="ts">
	import { enhance } from '$app/forms';
	import { online } from 'svelte/reactivity/window';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatLongDay, formatShortDay } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import type { PaymentMethod } from '#lib/server/services/cash.ts';
	import type { PageData, ActionData } from './$types';

	type Props = {
		data: Extract<PageData, { movementMode: 'liquidacion' }>;
		form: ActionData;
	};

	let { data, form }: Props = $props();

	const run = $derived(data.run);
	const offer = $derived(data.offer);
	const isOffline = $derived(false === online.current);
	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
	const OFFLINE = 'Sin conexión. Registra el pago cuando tengas señal.';

	/* svelte-ignore state_referenced_locally */
	let method = $state<PaymentMethod>(run.bankAccount ? 'TRANSFER' : 'CASH');
</script>

<svelte:head>
	<title>Pagar nómina · {run.employeeName} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pagar nómina">
			<IconButton icon="close" label="Cerrar" href={data.volver} />
		</ScreenHeader>
	{/snippet}

	{#if !offer.ok}
		<Notice tone="info">{offer.message}</Notice>
		<div class="screen__action">
			<Button href={data.volver} variant="secondary">Cancelar</Button>
		</div>
	{:else}
		<UnsavedChangesGuard form="payment" />
		<Notice tone="info">
			Liquidación de {run.employeeName} · semana {run.weekNumber} · {formatShortDay(
				run.periodStart
			)} – {formatLongDay(run.periodEnd)}
		</Notice>
		<form
			id="payment"
			class="form-stack payroll-payment"
			method="POST"
			novalidate
			use:enhance={withBannerScroll(
				() =>
					({ update }) =>
						update({ reset: false })
			)}
		>
			<FormBanner message={isOffline ? OFFLINE : errors.banner} />
			<input type="hidden" name="net_pay" value={run.netPay} />

			<div class="field-row">
				<Field label="Concepto" id="concept">
					<Input id="concept" value={CASH_CONCEPT_LABELS.PAYROLL} readonly />
				</Field>
				<Field label="Pagado a" id="payee">
					<Input id="payee" value={run.employeeName} readonly />
				</Field>
			</div>

			<Choice legend="Método" error={errorOf('payment_method')}>
				{#each offer.methods as value (value)}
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
					label="Cuenta"
					id="bank_account"
					hint={run.bankAccount
						? 'Tomada de los datos del empleado. Puedes cambiarla para este pago.'
						: undefined}
					error={errorOf('bank_account')}
				>
					<Input
						id="bank_account"
						name="bank_account"
						placeholder="Ej. Bancolombia ahorros 123-456789-01"
						value={run.bankAccount ?? undefined}
						required
						aria-invalid={undefined !== errorOf('bank_account')}
					/>
				</Field>
			{/if}

			<div class="field-row">
				<Field label="Neto a pagar" id="amount" hint="El de la liquidación guardada.">
					<Input id="amount" value={formatPesos(run.netPay)} readonly />
				</Field>
				<Field label="Fecha" id="movement_date" error={errorOf('movement_date')}>
					<Input
						id="movement_date"
						name="movement_date"
						type="date"
						max={offer.isFutureDateAllowed ? undefined : data.today}
						value={run.paymentDate}
						required
						aria-invalid={undefined !== errorOf('movement_date')}
					/>
				</Field>
			</div>

			<Field
				label="Nota (opcional)"
				id="notes"
				hint="La ve todo el equipo, nunca el empleado."
				error={errorOf('notes')}
			>
				<Textarea id="notes" name="notes" />
			</Field>

			<p class="note">Al registrar el pago la liquidación queda congelada.</p>

			<div class="screen__action">
				<Button href={data.volver} variant="secondary">Cancelar</Button>
				<Button type="submit" disabled={isOffline}>Guardar pago</Button>
			</div>
		</form>
	{/if}
</Screen>

<style>
	.field-row {
		display: flex;
		gap: var(--control-gap);
	}
</style>
