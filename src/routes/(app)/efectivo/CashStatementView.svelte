<script lang="ts">
	import Badge from '$lib/components/Badge.svelte';
	import Card from '$lib/components/Card.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import { formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos, formatReceiptNumber, formatSignedPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import type {
		CashStatement,
		KeptAs,
		StatementGroup,
		StatementMovement
	} from '$lib/server/services/cash-handovers';

	// A person's tab, the same whoever reads it: the all-time «Por entregar» and «Depósitos de
	// clientes» on top, «Al día» when both are $0, the deposits by order, then the range's movements,
	// order by order, and entregas given and received. The range is a GET form, so a range is a URL.
	interface Props {
		statement: CashStatement;
	}

	let { statement }: Props = $props();

	const isSettled = $derived(0 === statement.pending && 0 === statement.depositsHeld);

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

	// The drawer's words: «recibo de caja # 0003», capitalised when it opens the meta part.
	function receiptName({
		amount,
		receiptNumber
	}: {
		amount: number;
		receiptNumber: number;
	}): string {
		const name = 0 < amount ? 'recibo de caja' : 'comprobante de egreso';
		return `${name} # ${formatReceiptNumber(receiptNumber)}`;
	}

	function receipt(movement: StatementMovement): string {
		const name = receiptName(movement);
		return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
	}

	// Why a movement doesn't count: a deposit is in Depósitos de clientes, anything else in the bank.
	function uncountedReason(movement: StatementMovement): string {
		return movement.isDeposit && 'CASH' === movement.paymentMethod
			? 'cuenta en Depósitos de clientes'
			: 'no cuenta: está en el banco';
	}

	// Why a deposit refunded other than in cash counts: the cash stayed with its holder.
	const KEPT_REASONS: Record<KeptAs, string> = {
		TRANSFER: 'devuelto por transferencia: ahora es efectivo por entregar',
		RETAINED: 'retenido del depósito: ahora es efectivo por entregar',
		OTHER: 'devuelto por otro medio: ahora es efectivo por entregar'
	};

	function countReason(movement: StatementMovement): string {
		if (null !== movement.keptAs) {
			return KEPT_REASONS[movement.keptAs];
		}
		return null === movement.counted ? uncountedReason(movement) : receipt(movement);
	}

	// A transfer says why it doesn't count instead of its receipt, a deposit refunded other than in
	// cash why it does. An expense paid out of the tab says who recorded it: the manager, on the
	// person's behalf.
	function movementMeta(group: StatementGroup, movement: StatementMovement): string {
		return [
			formatShortDay(movement.movementDate),
			PAYMENT_METHOD_LABELS[movement.paymentMethod],
			countReason(movement),
			...(null === movement.corrects ? [] : [`corrige el ${receiptName(movement.corrects)}`]),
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

	const breakdown = $derived(statement.breakdown);

	function submitOnChange(event: Event & { currentTarget: HTMLFormElement }) {
		event.currentTarget.requestSubmit();
	}
</script>

<div class="cards">
	<Card>
		{#snippet head()}
			<b class="card-label">Por entregar</b>
			{#if isSettled}
				<Badge tone="completed">Al día</Badge>
			{/if}
		{/snippet}
		<!-- With a past Hasta the breakdown closes on that day: today's figure would contradict it. -->
		{#if null === breakdown.closingDate}
			<b class="pending">{formatBalance(statement.pending)}</b>
		{/if}
		<!-- The range below, line by line: the two lines are the two lists under it. -->
		<dl class="breakdown">
			<dt>Tenía al {formatShortDay(breakdown.openingDate)}</dt>
			<dd>{formatBalance(breakdown.opening)}</dd>
			<dt>+ Movimientos</dt>
			<dd>{formatSignedPesos(breakdown.movements)}</dd>
			<dt>+ Entregas</dt>
			<dd>{formatSignedPesos(breakdown.handovers)}</dd>
			<dt class="breakdown__total">
				{null === breakdown.closingDate
					? '= Por entregar'
					: `= Tenía al ${formatShortDay(breakdown.closingDate)}`}
			</dt>
			<dd class="breakdown__total">{formatBalance(breakdown.closing)}</dd>
		</dl>
	</Card>

	<div>
		<Card>
			{#snippet head()}
				<b class="card-label">Depósitos de clientes</b>
			{/snippet}
			<b class="pending">{formatPesos(statement.depositsHeld)}</b>
			<p class="meta card-hint">Los depósitos en efectivo para devolver a los clientes.</p>
		</Card>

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
	</div>
</div>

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
			<li class={['movement', null === movement.counted && 'movement--uncounted']}>
				<span class="movement__text">
					<span>{title(group, movement)}</span>
					<span class="meta">{movementMeta(group, movement)}</span>
				</span>
				{#if null !== movement.counted}
					<b>{formatSignedPesos(movement.counted)}</b>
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

	.cards {
		display: grid;
		gap: var(--space-5);
		align-items: start;
	}

	.cards :global(.card) {
		margin-bottom: 0;
	}

	@container (width >= 1024px) {
		.cards {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}
	}

	.breakdown {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--space-1) var(--space-5);
		margin: var(--space-3) 0 0;
		color: var(--text-secondary);
	}

	.breakdown dd {
		margin: 0;
		text-align: right;
	}

	.breakdown__total {
		padding-top: var(--space-1);
		font-weight: 700;
		color: var(--text-body);
		border-top: var(--border-w-hair) solid var(--border-strong);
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
