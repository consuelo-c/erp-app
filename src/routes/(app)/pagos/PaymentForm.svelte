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
	import { formatBalance, formatInteger } from '#lib/format.ts';
	import { parsePesos } from '#lib/payroll.ts';
	import { COLLECT_CONCEPT_LABELS, PAYMENT_MODE_LABELS } from '#lib/labels.ts';
	import { summarizeMoney } from '#lib/orders.ts';
	import {
		COLLECT_MODE,
		collectModes,
		isCollectConcept,
		remainingToCollect,
		type CollectConcept,
		type CollectOffer,
		type ModeOffer,
		type PickedMode
	} from '#lib/payment-offer.ts';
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

	let chosen = $state<PickedMode | null>(null);
	let isBlocked = $state(false);

	const MAX_BAR_OPTIONS = 4;
	const OFFLINE = 'Sin conexión. Registra el pago cuando tengas señal.';

	const offered = $derived(offer.ok ? offer.modes : []);
	const collectOffers = $derived(collectModes(offer));
	function pendingAsInput(offered: ModeOffer | undefined): string {
		const pending = offered?.limit ?? 0;
		return 0 < pending ? formatInteger(pending) : '';
	}
	function openingCollect(): CollectOffer | undefined {
		const asked = collectOffers.find((each) => each.mode === data.collectConcept);
		return asked ?? collectOffers[0];
	}
	const opening = openingCollect();
	let collectPick = $state<CollectConcept>(opening?.mode ?? 'INSTALLMENT');
	let typedCollect = $state(pendingAsInput(opening));
	const collectMode = $derived(
		collectOffers.find((each) => each.mode === collectPick) ?? collectOffers[0]
	);
	const canCollect = $derived(null !== order && 0 < collectOffers.length);
	const modes = $derived(
		offered.flatMap<{ key: PickedMode; mode: ModeOffer }>((each) => {
			if (!canCollect || !isCollectConcept(each.mode)) {
				return [{ key: each.mode, mode: each }];
			}
			return each === collectOffers[0] ? [{ key: COLLECT_MODE, mode: each }] : [];
		})
	);
	const fallback = $derived.by(() => {
		const isOwed = null !== order && 0 < order.money.toCollect;
		const first = isOwed ? modes.find((each) => COLLECT_MODE === each.key) : undefined;
		return first ?? modes.find((each) => 'REFUND' === each.key) ?? modes[0];
	});
	const picked = $derived(modes.find((each) => each.key === chosen) ?? fallback);
	const mode = $derived(picked?.mode);
	const isCollect = $derived(COLLECT_MODE === picked?.key);

	function pickCollect(offered: CollectOffer): void {
		collectPick = offered.mode;
		typedCollect = pendingAsInput(offered);
	}
	const isOffline = $derived(false === online.current);
	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const fieldProps = $derived({
		money: order?.money ?? null,
		isAmountLocked: null !== receivable,
		clientName: receivable?.client.name ?? order!.client.name,
		options: data.options,
		today: data.today,
		hasCashTab: data.hasCashTab,
		latestCuadre: data.latestCuadre,
		activeIncidents: data.activeIncidents,
		errorOf: errors.of
	});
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
					{#each modes as option (option.key)}
						<Chip
							type="radio"
							name="picked"
							value={option.key}
							label={COLLECT_MODE === option.key ? 'Cobrar' : PAYMENT_MODE_LABELS[option.mode.mode]}
							checked={option.key === picked.key}
							onchange={() => (chosen = option.key)}
						/>
					{/each}
				</Choice>
			{/if}

			{#if 'REFUND' === mode.mode && null !== order}
				<p class="meta">Depósito por devolver {formatBalance(order.money.depositToReturn)}</p>
			{/if}

			{#if isCollect && 1 < collectOffers.length}
				<Choice legend="¿Qué cobras?">
					{#each collectOffers as option (option.mode)}
						<Chip
							type="radio"
							name="collect"
							value={option.mode}
							label="{COLLECT_CONCEPT_LABELS[option.mode]} {formatBalance(option.limit ?? 0)}"
							checked={option.mode === collectPick}
							onchange={() => pickCollect(option)}
						/>
					{/each}
				</Choice>
			{/if}

			{#snippet fields(shown: ModeOffer)}
				{#if isCollect}
					<PaymentFields
						mode={shown}
						bind:typed={typedCollect}
						remaining={remainingToCollect(collectOffers, collectPick)}
						{...fieldProps}
						bind:isBlocked
					/>
				{:else}
					<PaymentFields mode={shown} {...fieldProps} bind:isBlocked />
				{/if}
			{/snippet}

			{#key picked.key}
				{@render fields(isCollect ? collectMode : mode)}
			{/key}

			<div class="screen__action">
				<Button href={data.volver} variant="secondary">Cancelar</Button>
				<Button type="submit" disabled={isOffline || isBlocked}>
					{isCollect ? `Guardar ${formatBalance(parsePesos(typedCollect))}` : 'Guardar pago'}
				</Button>
			</div>
		</form>
	{/if}
</Screen>

<style>
	.payment__lead {
		margin: 0 0 var(--space-8);
	}
</style>
