<script lang="ts">
	import Badge from '$lib/components/Badge.svelte';
	import Card from '$lib/components/Card.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import { addDays, formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos, formatReceiptNumber, formatSignedPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import type {
		CashStatement,
		StatementGroup,
		StatementMovement
	} from '$lib/server/services/cash-handovers';

	// A person's tab, the same whoever reads it: the all-time «Por entregar» and «Depósitos de
	// clientes» on top, «Al día» when both are $0, the deposits by order, then the range's movements,
	// order by order, and entregas given and received. The range is a GET form, so a range is a URL.
	interface Props {
		statement: CashStatement;
		variant?: string;
	}

	let { statement, variant = 'hint' }: Props = $props();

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

	function receipt({ amount, receiptNumber }: StatementMovement): string {
		const name = 0 < amount ? 'Recibo de caja' : 'Comprobante de egreso';
		return `${name} # ${formatReceiptNumber(receiptNumber)}`;
	}

	// Why a movement doesn't count: a deposit is in Depósitos de clientes, anything else in the bank.
	function uncountedReason(movement: StatementMovement): string {
		return movement.isDeposit && 'CASH' === movement.paymentMethod
			? 'cuenta en Depósitos de clientes'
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

	// PROTOTYPE (#806), throwaway: four ways to explain «Por entregar». `?variant=` hint, breakdown, subtotals, ledger.
	// The opening balance assumes Hasta is today (pending is all-time).

	const movementsSum = $derived(
		statement.groups
			.flatMap((group) => group.movements)
			.filter((movement) => movement.isCounted)
			.reduce((sum, movement) => sum + movement.amount, 0)
	);
	const handoversSum = $derived(
		statement.handovers.reduce(
			(sum, handover) => sum + (handover.isReceived ? handover.amount : -handover.amount),
			0
		)
	);
	const opening = $derived(statement.pending - movementsSum - handoversSum);
	const openingDay = $derived(formatShortDay(addDays(statement.range.from, -1)));

	type Entry = {
		key: string;
		date: string;
		title: string;
		meta: string;
		delta: number;
		isCounted: boolean;
		balance?: number;
	};
	const ledger = $derived.by(() => {
		const entries: Entry[] = [
			...statement.groups.flatMap((group) =>
				group.movements.map((movement) => ({
					key: `m${movement.id}`,
					date: movement.movementDate,
					title: title(group, movement),
					meta: movementMeta(group, movement),
					delta: movement.isCounted ? movement.amount : 0,
					isCounted: movement.isCounted
				}))
			),
			...statement.handovers.map((handover) => ({
				key: `h${handover.id}`,
				date: handover.handoverDate,
				title: handoverTitle(handover),
				meta: handoverMeta(handover),
				delta: handover.isReceived ? handover.amount : -handover.amount,
				isCounted: true
			}))
		].sort((first, second) => first.date.localeCompare(second.date));
		let balance = opening;
		for (const entry of entries) {
			balance += entry.delta;
			entry.balance = balance;
		}
		return entries.reverse();
	});

	function submitOnChange(event: Event & { currentTarget: HTMLFormElement }) {
		event.currentTarget.requestSubmit();
	}
</script>

<Card>
	{#snippet head()}
		<b class="card-label">Por entregar</b>
		{#if isSettled}
			<Badge tone="completed">Al día</Badge>
		{/if}
	{/snippet}
	<b class="pending">{formatBalance(statement.pending)}</b>
	{#if 'hint' === variant}
		<p class="meta card-hint">
			Lo que hay que entregar hoy: los pagos y otros ingresos recibidos en efectivo y las entregas
			recibidas, menos los gastos pagados y lo ya entregado. Los depósitos van aparte.
		</p>
	{:else if 'breakdown' === variant}
		<dl class="breakdown">
			<dt>Tenía al {openingDay}</dt>
			<dd>{formatBalance(opening)}</dd>
			<dt>+ Movimientos</dt>
			<dd>{formatSignedPesos(movementsSum)}</dd>
			<dt>+ Entregas</dt>
			<dd>{formatSignedPesos(handoversSum)}</dd>
			<dt class="breakdown__total">= Por entregar</dt>
			<dd class="breakdown__total">{formatBalance(statement.pending)}</dd>
		</dl>
	{:else}
		<p class="meta card-hint">
			Todo el efectivo recibido, sin los depósitos, menos lo ya entregado.
		</p>
	{/if}
</Card>

<div class="deposits-card">
	<Card>
		{#snippet head()}
			<b class="card-label">Depósitos de clientes</b>
		{/snippet}
		<b class="pending">{formatPesos(statement.depositsHeld)}</b>
		<p class="meta card-hint">Los depósitos en efectivo para devolver a los clientes.</p>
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

{#if 'ledger' === variant}
	<h2 class="section-title">Movimientos y entregas</h2>
	<p class="meta">
		Del más reciente al más antiguo. «Queda» es lo que había por entregar después de cada uno.
	</p>
	<ul class="detail-list">
		{#each ledger as entry (entry.key)}
			<li class={['movement', !entry.isCounted && 'movement--uncounted']}>
				<span class="movement__text">
					<span>{entry.title}</span>
					<span class="meta">{entry.meta}</span>
				</span>
				<span class="ledger-amounts">
					<b>{entry.isCounted ? formatSignedPesos(entry.delta) : 'no cuenta'}</b>
					<span class="meta">Queda {formatBalance(entry.balance ?? 0)}</span>
				</span>
			</li>
		{/each}
		<li class="movement">
			<span class="movement__text"><span>Tenía al {openingDay}</span></span>
			<b>{formatBalance(opening)}</b>
		</li>
	</ul>
{:else if 'subtotals' === variant}
	<h2 class="section-title subtotal">
		<span>Movimientos</span><span>{formatSignedPesos(movementsSum)}</span>
	</h2>
	<p class="meta">
		Los cobros en efectivo suman; los gastos pagados restan. Lo que está en el banco no cuenta.
	</p>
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

	<h2 class="section-title subtotal">
		<span>Entregas</span><span>{formatSignedPesos(handoversSum)}</span>
	</h2>
	<p class="meta">Lo recibido suma; lo entregado resta.</p>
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
{:else}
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
		color: var(--text-primary);
		border-top: 1px solid currentcolor;
	}

	.subtotal {
		display: flex;
		justify-content: space-between;
	}

	.ledger-amounts {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		align-items: flex-end;
		white-space: nowrap;
	}

	.movement--uncounted {
		color: var(--text-secondary);
	}
</style>
