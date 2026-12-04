<script lang="ts">
	import MoneyRows from '$lib/components/MoneyRows.svelte';
	import { formatClockTime, formatLongDay, formatShortDay } from '$lib/datetime';
	import { formatPesos } from '$lib/format';
	import type { OrderPrintout } from '$lib/server/services/orders';
	import { printedContact } from '$lib/whatsapp';
	import HalfLetterPrintout from './HalfLetterPrintout.svelte';
	import PrintedObservations, { observationsRows } from './PrintedObservations.svelte';

	// The half-letter sheets the client signs on receiving the order: the client's data and the dates
	// open the first, the observaciones, the signature and the totals close the last. Pedidos and Despachos print it, each going
	// back to its own detail.
	let { printout, backHref }: { printout: OrderPrintout; backHref: string } = $props();

	const { order, company } = $derived(printout);
	const delivery = $derived(order.delivery);
	const pickup = $derived(order.pickup);
	// «Productos», Subtotal, Descuento and Transporte, above the statement's rows.
	const TOTALS_PRICE_ROWS = 4;
	const contact = $derived(printedContact(order.client.phone, order.client.whatsapp));
	// The pickup address only when the products come back from somewhere else.
	const isPickupElsewhere = $derived(
		delivery.address_1 !== pickup.address_1 || delivery.address_2 !== pickup.address_2
	);

	function tripWhen(date: string, time: string | null): string {
		return null === time
			? formatShortDay(date)
			: `${formatShortDay(date)}, ${formatClockTime(time)}`;
	}
</script>

{#snippet address(line1: string, line2: string | null)}
	<span>
		{line1}
		{#if line2}<br />{line2}{/if}
	</span>
{/snippet}

{#snippet opening()}
	<div>
		<div class="print-row"><span>Cliente</span><span>{order.client.name}</span></div>
		<div class="print-row">
			<span>{contact.label}</span><span>{contact.value}</span>
		</div>
		<div class="print-row">
			<span>Dirección de entrega</span>
			{#if 'CLIENT_PICKUP' === delivery.method}
				<span>Recoge el cliente en la bodega</span>
			{:else}
				{@render address(delivery.address_1, delivery.address_2)}
			{/if}
		</div>
		{#if 'CLIENT_RETURN' === pickup.method}
			<div class="print-row">
				<span>Dirección de recogida</span><span>Devuelve el cliente en la bodega</span>
			</div>
		{:else if isPickupElsewhere}
			<div class="print-row">
				<span>Dirección de recogida</span>
				{@render address(pickup.address_1, pickup.address_2)}
			</div>
		{/if}
	</div>

	<div>
		<div class="print-row">
			<span>Evento</span><span>{formatLongDay(order.eventDate)}</span>
		</div>
		<div class="print-row">
			<span>Entrega aproximada</span><span>{tripWhen(order.deliveryDate, delivery.time)}</span>
		</div>
		<div class="print-row">
			<span>Recogida tentativa</span><span>{tripWhen(order.pickupDate, pickup.time)}</span>
		</div>
		<div class="print-row"><span>Días cobrados</span><span>{order.rentalDays}</span></div>
	</div>
{/snippet}

{#snippet signature()}
	<div class="closing">
		<PrintedObservations observations={order.observations} />
		<!-- The client's proof of receipt: never sacrificed for space. -->
		<div class="signature">Recibí: Nombre / C.C. / NIT</div>
	</div>
{/snippet}

{#snippet totals()}
	<div>
		<div class="print-row"><span>Productos</span><span>{order.items.length}</span></div>
		<div class="print-row">
			<span>Subtotal</span><span>{formatPesos(order.itemsTotal)}</span>
		</div>
		<div class="print-row">
			<span>Descuento</span>
			<span>{0 === order.discount ? formatPesos(0) : `−${formatPesos(order.discount)}`}</span>
		</div>
		<div class="print-row">
			<span>Transporte</span><span>{formatPesos(order.transportCost)}</span>
		</div>
		<MoneyRows rows={order.money.rows} print />
	</div>
{/snippet}

<HalfLetterPrintout
	title="Remisión #{order.id}"
	{company}
	items={order.items}
	back={{ href: backHref, label: 'Volver al pedido' }}
	{opening}
	closingLeft={signature}
	closingRight={totals}
	closingRows={{
		left: 2 + observationsRows(order.observations),
		right: TOTALS_PRICE_ROWS + order.money.rows.length
	}}
/>

<style>
	.closing {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}

	.signature {
		width: 80%;
		padding-top: var(--space-2);
		font-size: var(--print-sm);
		color: var(--text-secondary);
		border-top: var(--border-w-hair) solid var(--border-strong);
	}
</style>
