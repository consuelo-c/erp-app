<script lang="ts">
	import type { Snippet } from 'svelte';
	import Card from '$lib/components/Card.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import { formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos, formatReceiptNumber, formatSignedPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import type {
		CashStatement,
		StatementGroup,
		StatementMovement
	} from '$lib/server/services/cash-handovers';

	// A person's tab: the all-time «Por entregar» and «Depósitos en poder» on top, the deposits by
	// order, then the range's movements, order by order, and entregas given and received. The range
	// is a GET form, so a range is a URL. On the manager's screen `status` sits by the card's label,
	// the amount under it. The person's own tab explains the card (`cardHint`) and who records handovers
	// (`footnote`). The manager reads «Depósitos en poder» better as whose deposits they are
	// (`depositsLabel`); each screen explains it in its own voice (`depositsHint`).
	interface Props {
		statement: CashStatement;
		status?: Snippet;
		cardHint?: string;
		depositsLabel?: string;
		depositsHint?: string;
		footnote?: string;
	}

	let {
		statement,
		status,
		cardHint,
		depositsLabel = 'Depósitos en poder',
		depositsHint,
		footnote
	}: Props = $props();

	// «#1043 · Pago»: the order, or the cuenta de cobro, it belongs to, and what it was. An expense
	// paid out of the tab has neither: «Insumos · Compra de jabón».
	function title(group: StatementGroup, movement: StatementMovement): string {
		const concept = CASH_CONCEPT_LABELS[movement.concept];
		if (null !== group.orderId) {
			return `#${group.orderId} · ${concept}`;
		}
		if (null !== group.receivableId) {
			return `Nº ${group.receivableId} · ${concept}`;
		}
		return null === movement.description ? concept : `${concept} · ${movement.description}`;
	}

	function isStandalone(group: StatementGroup): boolean {
		return null === group.orderId && null === group.receivableId;
	}

	function receipt({ amount, receiptNumber }: StatementMovement): string {
		const name = 0 < amount ? 'Recibo de caja' : 'Comprobante de egreso';
		return `${name} # ${formatReceiptNumber(receiptNumber)}`;
	}

	// Why a movement doesn't count: a deposit is in Depósitos en poder, anything else in the bank.
	function uncountedReason(movement: StatementMovement): string {
		return movement.isDeposit && 'CASH' === movement.paymentMethod
			? 'cuenta en Depósitos en poder'
			: 'no cuenta: está en el banco';
	}

	// A transfer says why it doesn't count instead of its receipt. An expense paid out of the tab
	// says who recorded it: the manager, on the person's behalf.
	function movementMeta(group: StatementGroup, movement: StatementMovement): string {
		return [
			formatShortDay(movement.movementDate),
			PAYMENT_METHOD_LABELS[movement.paymentMethod],
			movement.isCounted ? receipt(movement) : uncountedReason(movement),
			...(isStandalone(group) ? [`registró ${movement.recordedBy}`] : [])
		].join(' · ');
	}

	type Handover = CashStatement['handovers'][number];

	// «Entrega a Gloria Cárdenas» or «Recibida de Carlos Ospina»; an old one received by the drawer
	// names nobody.
	function handoverTitle({ isReceived, counterpart }: Handover): string {
		if (null === counterpart) {
			return 'Entrega a la caja';
		}
		return isReceived ? `Recibida de ${counterpart}` : `Entrega a ${counterpart}`;
	}

	// Its deposits' orders, and who recorded it: the receiver, or the manager on their behalf.
	function handoverMeta(handover: Handover): string {
		const orders = handover.orderIds.map((orderId) => `#${orderId}`).join(', ');
		return [
			formatShortDay(handover.handoverDate),
			...(0 === handover.depositsAmount
				? []
				: [`Depósitos ${formatPesos(handover.depositsAmount)} · ${orders}`]),
			`registró ${handover.recordedBy}`,
			...(null === handover.note ? [] : [`«${handover.note}»`])
		].join(' · ');
	}

	function handoverAmount({ isReceived, amount }: Handover): string {
		return `${isReceived ? '+' : '−'}${formatPesos(amount)}`;
	}

	function submitOnChange(event: Event & { currentTarget: HTMLFormElement }) {
		event.currentTarget.requestSubmit();
	}
</script>

<Card>
	{#snippet head()}
		<b class="card-label">Por entregar</b>
		{#if status}
			{@render status()}
		{:else}
			<b class="pending">{formatBalance(statement.pending)}</b>
		{/if}
	{/snippet}
	{#if status}
		<b class="pending">{formatBalance(statement.pending)}</b>
	{/if}
	{#if cardHint}
		<p class="meta card-hint">{cardHint}</p>
	{/if}
</Card>

<div class="deposits-card">
	<Card>
		{#snippet head()}
			<b class="card-label">{depositsLabel}</b>
		{/snippet}
		<b class="pending">{formatPesos(statement.depositsHeld)}</b>
		{#if depositsHint}
			<p class="meta card-hint">{depositsHint}</p>
		{/if}
	</Card>
</div>

{#if 0 < statement.deposits.length}
	<ul class="detail-list deposits">
		{#each statement.deposits as deposit (deposit.orderId)}
			<li class="movement">
				<span class="movement__text">
					<span>#{deposit.orderId}</span>
					<span class="meta">{deposit.clientName}</span>
				</span>
				<b>{formatPesos(deposit.amount)}</b>
			</li>
		{/each}
	</ul>
{/if}

<form method="get" class="range" onchange={submitOnChange}>
	<Field label="Desde" id="desde">
		<Input id="desde" name="desde" type="date" value={statement.range.from} />
	</Field>
	<Field label="Hasta" id="hasta">
		<Input id="hasta" name="hasta" type="date" value={statement.range.to} />
	</Field>
</form>

<h2 class="section-title">Movimientos</h2>
<ul class="detail-list">
	{#each statement.groups as group (group.movements[0].id)}
		{#each group.movements as movement (movement.id)}
			<li class={['movement', !movement.isCounted && 'movement--uncounted']}>
				<span class="movement__text">
					<span>{title(group, movement)}</span>
					<span class="meta">{movementMeta(group, movement)}</span>
				</span>
				{#if movement.isCounted}
					<b>{formatSignedPesos(movement.amount)}</b>
				{:else}
					<span>{formatBalance(movement.amount)}</span>
				{/if}
			</li>
		{/each}
	{/each}
</ul>

<h2 class="section-title">Entregas</h2>
{#if 0 === statement.handovers.length}
	<p class="meta">Ninguna en estas fechas.</p>
{:else}
	<ul class="detail-list">
		{#each statement.handovers as handover (handover.id)}
			<li class="movement">
				<span class="movement__text">
					<span>{handoverTitle(handover)}</span>
					<span class="meta">{handoverMeta(handover)}</span>
				</span>
				<b>{handoverAmount(handover)}</b>
			</li>
		{/each}
	</ul>
{/if}

{#if footnote}
	<p class="meta footnote">{footnote}</p>
{/if}

<style>
	.card-label {
		font-size: var(--text-base);
	}

	.pending {
		font-size: var(--text-3xl);
	}

	.card-hint {
		margin: var(--space-1) 0 0;
	}

	.footnote {
		margin-top: var(--space-7);
	}

	.deposits-card {
		margin-top: var(--space-5);
	}

	.deposits {
		margin-top: var(--space-5);
	}

	.range {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-5);
		margin-bottom: var(--space-9);
	}

	.movement {
		padding: var(--space-4) 0;
	}

	.movement__text {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}

	.movement--uncounted {
		color: var(--text-secondary);
	}
</style>
