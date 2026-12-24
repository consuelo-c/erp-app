<script lang="ts">
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { online } from 'svelte/reactivity/window';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatBalance } from '#lib/format.ts';
	import { PAYMENT_MODE_LABELS } from '#lib/labels.ts';
	import { summarizeMoney } from '#lib/orders.ts';
	import type { OfferedMode } from '#lib/payment-offer.ts';
	import PaymentFields from './PaymentFields.svelte';
	import type { PageData, ActionData } from './$types';

	type Props = {
		data: Extract<PageData, { movementMode: null }>;
		form: ActionData;
	};

	let { data, form }: Props = $props();

	const order = $derived(data.order);
	const receivable = $derived(data.receivable);
	const offer = $derived(data.offer);

	let chosen = $state<OfferedMode | null>(null);
	let isBlocked = $state(false);

	const MAX_BAR_OPTIONS = 4;
	const OFFLINE = 'Sin conexión. Registra el pago cuando tengas señal.';

	const modes = $derived(offer.ok ? offer.modes : []);
	const mode = $derived(modes.find((each) => each.mode === chosen) ?? modes[0]);
	const isOffline = $derived(false === online.current);
	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const lead = $derived(
		null !== receivable
			? `Cuenta de cobro Nº ${receivable.id} · ${receivable.client.name} · Saldo ${formatBalance(receivable.balance)}`
			: [
					`Pedido #${order!.id}`,
					order!.client.name,
					...summarizeMoney(
						order!.money.rows,
						null === order!.receivableId
							? ['balance', 'owedToClient', 'depositReceived']
							: ['receivable', 'depositReceived']
					)
				].join(' · ')
	);
</script>

<svelte:head>
	<title
		>Cobrar o devolver · {null !== receivable
			? `Cuenta de cobro Nº ${receivable.id}`
			: `Pedido #${order?.id}`} · Banquetes Consuelo C</title
	>
</svelte:head>

{#snippet receivableLink()}
	{#if null !== offer.receivableLink}
		<p>
			<a
				href="{resolve('/(app)/pagos')}?{new URLSearchParams({
					cuenta: String(offer.receivableLink)
				})}"
			>
				Pagar la cuenta de cobro Nº {offer.receivableLink}
			</a>
		</p>
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cobrar o devolver">
			<IconButton icon="close" label="Cerrar" href={data.volver} />
		</ScreenHeader>
	{/snippet}

	<p class="meta payment__lead">{lead}</p>

	{#if !offer.ok}
		<Notice tone="info">{offer.message}</Notice>
		{@render receivableLink()}
		<div class="screen__action">
			<Button href={data.volver} variant="secondary">Cancelar</Button>
		</div>
	{:else if mode}
		{@render receivableLink()}
		<UnsavedChangesGuard form="payment" />
		<form
			id="payment"
			class="form-stack"
			method="POST"
			novalidate
			use:enhance={withBannerScroll(
				() =>
					({ update }) =>
						update({ reset: false })
			)}
		>
			<FormBanner message={isOffline ? OFFLINE : errors.banner} />
			{#if null !== order}
				<Choice
					legend="¿Qué vas a registrar?"
					layout={modes.length <= MAX_BAR_OPTIONS ? 'grid' : 'scroll'}
					error={errors.of('mode')}
				>
					{#each modes as option (option.mode)}
						<Chip
							type="radio"
							name="picked"
							value={option.mode}
							label={PAYMENT_MODE_LABELS[option.mode]}
							checked={option.mode === mode.mode}
							onchange={() => (chosen = option.mode)}
						/>
					{/each}
				</Choice>
			{/if}

			{#if 'REFUND' === mode.mode && null !== order}
				<p class="meta">Depósito por devolver {formatBalance(order.money.depositToReturn)}</p>
			{/if}

			{#key mode.mode}
				<PaymentFields
					{mode}
					money={order?.money ?? null}
					isAmountLocked={null !== receivable}
					clientName={receivable?.client.name ?? order!.client.name}
					options={data.options}
					today={data.today}
					hasCashTab={data.hasCashTab}
					latestCuadre={data.latestCuadre}
					activeIncidents={data.activeIncidents}
					errorOf={errors.of}
					bind:isBlocked
				/>
			{/key}

			<div class="screen__action">
				<Button type="submit" disabled={isOffline || isBlocked}>Guardar pago</Button>
				<Button href={data.volver} variant="secondary">Cancelar</Button>
			</div>
		</form>
	{/if}
</Screen>

<style>
	.payment__lead {
		margin: 0 0 var(--space-8);
	}
</style>
