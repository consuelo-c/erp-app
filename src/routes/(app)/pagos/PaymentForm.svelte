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

	type PrototypeMode = OfferedMode | 'COLLECT';
	let chosen = $state<PrototypeMode | null>(null);
	let isBlocked = $state(false);

	const MAX_BAR_OPTIONS = 4;
	const OFFLINE = 'Sin conexión. Registra el pago cuando tengas señal.';

	const modes = $derived(offer.ok ? offer.modes : []);
	const installment = $derived(modes.find((each) => 'INSTALLMENT' === each.mode));
	const securityDeposit = $derived(modes.find((each) => 'SECURITY_DEPOSIT' === each.mode));
	const hasCollect = $derived(null !== order && (!!installment || !!securityDeposit));
	const balanceDue = $derived(order?.money.concepts.INSTALLMENT.pending ?? 0);
	const depositDue = $derived(order?.money.concepts.SECURITY_DEPOSIT.pending ?? 0);
	type PrototypeOption = { mode: PrototypeMode; label: string };
	const prototypeOptions = $derived<PrototypeOption[]>([
		...(hasCollect ? [{ mode: 'COLLECT' as const, label: 'Cobrar' }] : []),
		...modes
			.filter((each) => !hasCollect || !['INSTALLMENT', 'SECURITY_DEPOSIT'].includes(each.mode))
			.map((each) => ({ mode: each.mode, label: PAYMENT_MODE_LABELS[each.mode] }))
	]);
	const opensOnCollect = $derived(hasCollect && 0 < (order?.money.toCollect ?? 0));
	const hasRefund = $derived(modes.some((each) => 'REFUND' === each.mode));
	const opensOnRefund = $derived(hasRefund && 0 < (order?.money.depositToReturn ?? 0));
	const defaultMode = $derived.by((): PrototypeMode | undefined => {
		if (opensOnCollect) {
			return 'COLLECT';
		}
		if (opensOnRefund) {
			return 'REFUND';
		}
		return prototypeOptions[0]?.mode;
	});
	const pickedMode = $derived(chosen ?? defaultMode);
	const isCollect = $derived('COLLECT' === pickedMode);
	const mode = $derived(
		modes.find((each) => each.mode === pickedMode) ?? installment ?? securityDeposit ?? modes[0]
	);
	let collectBalance = $state<number | null>(null);
	let collectDeposit = $state<number | null>(null);
	const collectTotal = $derived((collectBalance ?? balanceDue) + (collectDeposit ?? depositDue));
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
					layout={prototypeOptions.length <= MAX_BAR_OPTIONS ? 'grid' : 'scroll'}
					error={errors.of('mode')}
				>
					{#each prototypeOptions as option (option.mode)}
						<Chip
							type="radio"
							name="picked"
							value={option.mode}
							label={option.label}
							checked={option.mode === pickedMode}
							onchange={() => (chosen = option.mode)}
						/>
					{/each}
				</Choice>
			{/if}

			{#if 'REFUND' === mode.mode && null !== order}
				<p class="meta">Depósito por devolver {formatBalance(order.money.depositToReturn)}</p>
			{/if}

			{#if isCollect}
				<div class="collect">
					<p class="meta">Prellenado con lo que falta por cobrar. Baja o pon en 0 lo que no se cobre hoy.</p>
					<label class="collect__row">
						<span>Saldo <span class="meta">pendiente {formatBalance(balanceDue)}</span></span>
						<input class="collect__input" inputmode="numeric" value={collectBalance ?? balanceDue} oninput={(event) => (collectBalance = Number(event.currentTarget.value.replace(/\D/g, '')) || 0)} />
					</label>
					<label class="collect__row">
						<span>Depósito <span class="meta">pendiente {formatBalance(depositDue)}</span></span>
						<input class="collect__input" inputmode="numeric" value={collectDeposit ?? depositDue} oninput={(event) => (collectDeposit = Number(event.currentTarget.value.replace(/\D/g, '')) || 0)} />
					</label>
					<p class="collect__total">
						<span>Cobrar</span><b>{formatBalance(collectTotal)}</b>
					</p>
					<p class="meta">Se guardan dos movimientos: un Pago y un depósito, con el mismo medio de pago.</p>
				</div>
			{/if}
			<div class={['proto-fields', isCollect && 'proto-fields--collect']}>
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
			</div>

			<div class="screen__action">
				<Button href={data.volver} variant="secondary">Cancelar</Button>
				<Button type="submit" disabled={isOffline || isBlocked || isCollect}>
					{isCollect ? 'Guardar (prototipo)' : 'Guardar pago'}
				</Button>
			</div>
		</form>
	{/if}
</Screen>

<style>
	/* PROTOTYPE (#1231) */
	.proto-fields {
		display: contents;
	}

	.proto-fields--collect :global(.field:has(#amount)) {
		display: none;
	}

	.collect {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-7);
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-card);
	}

	.collect p {
		margin: 0;
	}

	.collect__row {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
	}

	.collect__row .meta {
		display: block;
	}

	.collect__input {
		box-sizing: border-box;
		width: 9rem;
		min-height: 48px;
		padding: 0 var(--space-5);
		font: var(--type-input);
		text-align: right;
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.collect__total {
		display: flex;
		justify-content: space-between;
		padding-top: var(--space-4);
		font-size: var(--text-lg);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.payment__lead {
		margin: 0 0 var(--space-8);
	}
</style>
