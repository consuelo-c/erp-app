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
	import { PAYMENT_MODE_LABELS } from '#lib/labels.ts';
	import { summarizeMoney } from '#lib/orders.ts';
	import type { ModeOffer, OfferedMode } from '#lib/payment-offer.ts';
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

	type PickKey = OfferedMode | 'COLLECT';

	let chosen = $state<PickKey | null>(null);
	let isBlocked = $state(false);

	const MAX_BAR_OPTIONS = 4;
	const OFFLINE = 'Sin conexión. Registra el pago cuando tengas señal.';

	const offered = $derived(offer.ok ? offer.modes : []);
	const collect = $derived({
		saldo: offered.find((each) => 'INSTALLMENT' === each.mode) ?? null,
		deposit: offered.find((each) => 'SECURITY_DEPOSIT' === each.mode) ?? null
	});
	function initialRow(offered: ModeOffer | null): string {
		const pending = offered?.limit ?? 0;
		return 0 < pending ? formatInteger(pending) : '';
	}
	/* svelte-ignore state_referenced_locally */
	let typedSaldo = $state(initialRow(collect.saldo));
	/* svelte-ignore state_referenced_locally */
	let typedDeposit = $state(initialRow(collect.deposit));
	const total = $derived(parsePesos(typedSaldo) + parsePesos(typedDeposit));
	const canCollect = $derived(
		null !== order && (null !== collect.saldo || null !== collect.deposit)
	);
	const modes = $derived(
		offered.flatMap<{ key: PickKey; mode: ModeOffer }>((each) => {
			if (!canCollect || !['INSTALLMENT', 'SECURITY_DEPOSIT'].includes(each.mode)) {
				return [{ key: each.mode, mode: each }];
			}
			return each === (collect.saldo ?? collect.deposit) ? [{ key: 'COLLECT', mode: each }] : [];
		})
	);
	const fallback = $derived.by(() => {
		const isOwed = null !== order && 0 < order.money.toCollect;
		const first = isOwed ? modes.find((each) => 'COLLECT' === each.key) : undefined;
		return first ?? modes.find((each) => 'REFUND' === each.key) ?? modes[0];
	});
	const picked = $derived(modes.find((each) => each.key === chosen) ?? fallback);
	const mode = $derived(picked?.mode);
	const isCollect = $derived('COLLECT' === picked?.key);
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
					{#each modes as option (option.key)}
						<Chip
							type="radio"
							name="picked"
							value={option.key}
							label={'COLLECT' === option.key ? 'Cobrar' : PAYMENT_MODE_LABELS[option.mode.mode]}
							checked={option.key === picked.key}
							onchange={() => (chosen = option.key)}
						/>
					{/each}
				</Choice>
			{/if}

			{#if 'REFUND' === mode.mode && null !== order}
				<p class="meta">Depósito por devolver {formatBalance(order.money.depositToReturn)}</p>
			{/if}

			{#key picked.key}
				<PaymentFields
					{mode}
					collect={isCollect ? collect : null}
					bind:typedSaldo
					bind:typedDeposit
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
				<Button href={data.volver} variant="secondary">Cancelar</Button>
				<Button type="submit" disabled={isOffline || isBlocked}>
					{isCollect ? `Guardar ${formatBalance(total)}` : 'Guardar pago'}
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
