<script lang="ts">
	import MoneyRows from '$lib/components/MoneyRows.svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { online } from 'svelte/reactivity/window';
	import ActionMenu, { type MenuAction } from '$lib/components/ActionMenu.svelte';
	import Badge, { ORDER_STATUS_TONES } from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import {
		formatClockTime,
		formatInstant,
		formatInstantTime,
		formatLongDay,
		formatShortDay
	} from '$lib/datetime';
	import { receivableLine } from '$lib/dispatch';
	import { formatBalance, formatPesos, formatReceiptNumber } from '$lib/format';
	import { DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS, RETURN_METHOD_LABELS } from '$lib/labels';
	import { lineMark, loadChecklist, saveChecklist } from '$lib/offline';
	import {
		discountLabel,
		isIncidentReportable,
		isOtherProduct,
		nextOperationalStatus,
		type OperationalStatus
	} from '$lib/orders';
	import type { Carrier, OrderDetail, OrderPayment } from '$lib/server/services/orders';
	import { singleReach } from '$lib/whatsapp';
	import IncidentCards from '../../IncidentCards.svelte';
	import ReachLines from '../../ReachLines.svelte';
	import type { PageProps } from './$types';
	// PROTOTYPE (#831), throwaway: the order's one thread replaces the trip notes; same switches.
	import PrototypeSwitcher from '../../pedidos/[id]/prototype-notas/PrototypeSwitcher.svelte';
	import { stubNotas } from '../../pedidos/[id]/prototype-notas/stub';
	import NotasA from '../../pedidos/[id]/prototype-notas/VariantA.svelte';
	import NotasB from '../../pedidos/[id]/prototype-notas/VariantB.svelte';
	import NotasC from '../../pedidos/[id]/prototype-notas/VariantC.svelte';

	// The order as the warehouse and the driver work it: who, where, when, what, and its money.
	// No commercial action lives here: only the status button, and the payments collected on the road. Every control is 48px, for a phone in
	// the street.
	let { data, form }: PageProps = $props();

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const stubbed = $derived(stubNotas(Number(page.url.searchParams.get('notas') ?? 3)));

	const order = $derived(data.order);
	const delivery = $derived(order.delivery);
	const pickup = $derived(order.pickup);
	const id = $derived(String(order.id));

	// One button, one target; none on a draft, a cancelled or a completed order.
	const nextStatus = $derived(
		nextOperationalStatus({
			from: order.status,
			deliveryMethod: delivery.method,
			returnMethod: pickup.method
		})
	);
	// A copy from the phone, or signal lost after loading: read-only either way, every write and
	// every page that needs the server disabled. The browser's own events say so; nothing polls.
	const isOffline = $derived(null !== data.capturedAt || !online.current);

	// The header's «…» menu. Each one needs the server: offline it's there, greyed and disabled.
	// «Registrar pago» only as loaded with signal, and only with something to collect or give back.
	const menuActions: (MenuAction | false)[] = $derived([
		{
			label: 'Imprimir pedido',
			icon: 'printer',
			href: keepOrigin(resolve('/(app)/despachos/[id]/impresion', { id })),
			disabled: isOffline
		},
		{
			label: 'Historial',
			icon: 'file',
			href: keepOrigin(resolve('/(app)/despachos/[id]/historial', { id })),
			disabled: isOffline
		},
		!!data.paymentConcepts?.length && {
			label: 'Registrar pago',
			icon: 'wallet',
			href: keepOrigin(resolve('/(app)/despachos/[id]/pago', { id })),
			disabled: isOffline
		},
		isIncidentReportable(order) && {
			label: 'Reportar novedad',
			icon: 'alert',
			href: keepOrigin(resolve('/(app)/despachos/[id]/novedad', { id })),
			disabled: isOffline
		}
	]);

	// Ticking lines while picking, loading or picking up: only while there's a next step, kept on this
	// phone. A new status re-reads an empty list, so each stage counts from zero.
	type Item = OrderDetail['items'][number];
	const hasChecklist = $derived(null !== nextStatus);
	let ticked = $derived(loadChecklist(id, order.status));
	const tickedCount = $derived(order.items.filter(isTicked).length);
	const productsCount = $derived(
		hasChecklist ? `${tickedCount} de ${order.items.length} listos` : String(order.items.length)
	);

	function isTicked(item: Item): boolean {
		return ticked.includes(lineMark(item));
	}

	// Rebuilt from the current lines, so a line Ventas changed leaves no tick behind.
	function toggleLine(toggled: Item) {
		ticked = order.items
			.filter((item) => (item === toggled ? !isTicked(item) : isTicked(item)))
			.map(lineMark);
		saveChecklist(id, order.status, ticked);
	}

	let isAdvanceOpen = $state(false);
	let note = $state('');

	// PROTOTYPE (#831): the field adds a nota to the thread, so it starts empty.
	// eslint-disable-next-line @typescript-eslint/no-unused-vars -- throwaway prototype
	function startAdvance(to: OperationalStatus) {
		note = '';
		isAdvanceOpen = true;
	}

	// There's no way back, so it asks first; a refusal keeps the dialog open with its message.
	const closeOnSuccess: SubmitFunction = () => {
		return async ({ result, update }) => {
			if ('success' === result.type) {
				isAdvanceOpen = false;
			}
			await update({ reset: false });
		};
	};

	// Set by the payment entry's redirect: the payment just recorded, to tell the client.
	const recordedPayment = $derived(
		order.payments.find((payment) => String(payment.id) === page.url.searchParams.get('pago'))
	);

	function describePayment(payment: OrderPayment): string {
		const method = 'CASH' === payment.method ? 'en efectivo' : 'por transferencia';
		const receipt = 0 < payment.amount ? 'Recibo de caja' : 'Comprobante de egreso';
		const amount = formatPesos(Math.abs(payment.amount));
		const number = formatReceiptNumber(payment.receiptNumber);
		const standing = order.money.rows.find((row) => ['balance', 'owedToClient'].includes(row.kind));
		const after = standing ? ` ${standing.label} ${formatBalance(standing.amount ?? 0)}.` : '';
		return `Pago registrado: ${amount} ${method} · ${receipt} # ${number}.${after}`;
	}

	// The day the order was opened from (`?fecha=`): «Atrás» goes back to it, through the printout,
	// the timeline and the orders linked here. Without one, Despachos opens on today. The payment
	// just recorded isn't carried along.
	const originSearch = $derived.by(() => {
		const kept = [...page.url.searchParams].filter(([name]) => 'pago' !== name);
		return 0 === kept.length ? '' : `?${new URLSearchParams(kept)}`;
	});
	const backHref = $derived(`${resolve('/despachos')}${originSearch}`);

	function keepOrigin(href: string): string {
		return `${href}${originSearch}`;
	}

	function orderHref(orderId: number): string {
		return keepOrigin(resolve('/(app)/despachos/[id]', { id: String(orderId) }));
	}

	// The pickup address only when the products come back from somewhere else.
	const isPickupElsewhere = $derived(
		delivery.address_1 !== pickup.address_1 || delivery.address_2 !== pickup.address_2
	);
	// Handing the cuenta over is a delivery instruction, apart from the money rows.
	const deliveryInstruction = $derived(receivableLine(order));
	const days = $derived(`${order.rentalDays} ${1 === order.rentalDays ? 'día' : 'días'}`);

	function tripWhen(date: string, time: string | null): string {
		return null === time
			? formatShortDay(date)
			: `${formatShortDay(date)} · ${formatClockTime(time)}`;
	}

	function mapsHref(address: string): string {
		return `https://www.google.com/maps/search/?api=1&${new URLSearchParams({ query: address })}`;
	}
</script>

<svelte:head>
	<title>Pedido #{order.id} · Despachos · Banquetes Consuelo C</title>
</svelte:head>

{#snippet carrierRow(carrier: Carrier)}
	{@const reach = singleReach(carrier.phone, carrier.whatsapp)}
	<li class="detail-list__row--plain">
		<span>Transportador</span>
		<span
			>{carrier.name}{#if reach}
				·
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an external wa.me link -->
				<a href={reach.href}>{reach.text}</a>{/if}</span
		>
	</li>
{/snippet}

{#snippet lineName(item: Item)}
	<span>
		{item.qty} × {item.name}
		<span class="meta"
			>{formatPesos(item.unit_price)} c/u · {isOtherProduct(item) ? 'una vez' : days}</span
		>
	</span>
{/snippet}

{#snippet address(line1: string, line2: string | null)}
	<span class="address">
		<span>
			{line1}
			{#if line2}<span class="meta">{line2}</span>{/if}
		</span>
		<IconButton
			icon="pin"
			size="lg"
			label="Abrir en Google Maps"
			href={mapsHref(line1)}
			target="_blank"
			rel="noopener"
		/>
	</span>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pedido #{order.id}" {backHref}>
			{#snippet actions()}
				<span class="badges">
					<Badge tone={ORDER_STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
					{#if order.hasIncident}
						<Badge tone="error">Con novedad</Badge>
					{/if}
				</span>
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if isOffline}
		<div class="lead-notice">
			<Notice tone="warning">
				<strong class="modified__title">
					Sin señal{null === data.capturedAt
						? ''
						: ` · Datos de las ${formatInstantTime(data.capturedAt)}`}
				</strong>
				Marcar, registrar un pago, reportar una novedad, imprimir y ver el historial necesitan señal.
			</Notice>
		</div>
	{/if}

	{#if recordedPayment}
		<div class="lead-notice">
			<Notice tone="success">{describePayment(recordedPayment)}</Notice>
		</div>
	{/if}

	{#if null !== order.modifiedAfterStagingAt}
		<div class="lead-notice">
			<Notice tone="warning">
				<strong class="modified__title">⚠ Modificado después de separado</strong>
				Ventas lo cambió el {formatInstant(order.modifiedAfterStagingAt)}, después de separarlo.
				Revisa las líneas contra lo separado; el cambio está en Historial.
			</Notice>
		</div>
	{/if}

	<h2 class="section-title client">{order.client.name}</h2>
	<div class="reach">
		<ReachLines phone={order.client.phone} whatsapp={order.client.whatsapp} />
	</div>
	<div class="delivery-address">{@render address(delivery.address_1, delivery.address_2)}</div>

	{#if order.parentOrderId}
		<div class="lead-notice">
			<Notice tone="info">
				Extensión del pedido
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- orderHref() builds it with resolve() -->
				<a href={orderHref(order.parentOrderId)}>#{order.parentOrderId}</a>
			</Notice>
		</div>
	{/if}

	{#each order.extensions as extension (extension.id)}
		<div class="lead-notice">
			<Notice tone="info">
				Sigue en el pedido
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- orderHref() builds it with resolve() -->
				<a href={orderHref(extension.id)}>#{extension.id}</a>
			</Notice>
		</div>
	{/each}

	<h2 class="section-title">Evento</h2>
	<ul class="detail-list">
		<li><span>Fecha del evento</span><span>{formatLongDay(order.eventDate)}</span></li>
	</ul>

	<h2 class="section-title">Entrega y recogida</h2>
	<ul class="detail-list">
		<li><span>↑ Entrega</span><span>{tripWhen(order.deliveryDate, delivery.time)}</span></li>
		<li class="detail-list__row--plain">
			<span>Método de entrega</span><span>{DELIVERY_METHOD_LABELS[delivery.method]}</span>
		</li>
		{#if delivery.carrier}
			{@render carrierRow(delivery.carrier)}
		{/if}
		<li><span>↓ Recogida</span><span>{tripWhen(order.pickupDate, pickup.time)}</span></li>
		<li class="detail-list__row--plain">
			<span>Método de retorno</span><span>{RETURN_METHOD_LABELS[pickup.method]}</span>
		</li>
		{#if pickup.carrier}
			{@render carrierRow(pickup.carrier)}
		{/if}
		{#if isPickupElsewhere}
			<li class="detail-list__row--plain">
				<span>Dirección de recogida</span>
				{@render address(pickup.address_1, pickup.address_2)}
			</li>
		{/if}
		<li class="detail-list__row--plain">
			<span>Días cobrados</span><span>{order.rentalDays}</span>
		</li>
	</ul>

	{#key stubbed}
		{#if 'A' === variant}<NotasA notas={stubbed} />{/if}
		{#if 'B' === variant}<NotasB notas={stubbed} />{/if}
		{#if 'C' === variant}<NotasC notas={stubbed} />{/if}
	{/key}

	<h2 class="section-title">Productos ({productsCount})</h2>
	<ul class="detail-list">
		{#each order.items as item (item.product_id)}
			<li class={{ 'line--ticked': isTicked(item) }}>
				{#if hasChecklist}
					<label class="line__check">
						<input type="checkbox" checked={isTicked(item)} onchange={() => toggleLine(item)} />
						{@render lineName(item)}
					</label>
				{:else}
					{@render lineName(item)}
				{/if}
				<span>{formatPesos(item.line_total)}</span>
			</li>
		{/each}
	</ul>

	<h2 class="section-title">Totales</h2>
	<ul class="detail-list">
		<li class="detail-list__row--plain">
			<span>Subtotal</span><span>{formatPesos(order.itemsTotal)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>{discountLabel(order)}</span>
			<span>{0 === order.discount ? formatPesos(0) : `−${formatPesos(order.discount)}`}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Transporte</span><span>{formatPesos(order.transportCost)}</span>
		</li>
		<MoneyRows rows={order.money.rows} />
	</ul>
	{#if deliveryInstruction}
		<p class="note balance-note">{deliveryInstruction}</p>
	{/if}
	<!-- A balance informs and blocks nothing: the driver may collect it, or not. Never a billed or a
	paid order's: that Saldo isn't the driver's to collect. -->
	{#if null === order.money.concepts.INSTALLMENT.refusal}
		<p class="note balance-note">Saldo pendiente. No impide entregar.</p>
	{/if}

	<!-- Only as loaded with signal: offline, the «Con novedad» badge is all there is. -->
	{#if !isOffline && data.incidents?.length}
		<h2 class="section-title" id="novedades">Novedades ({data.incidents.length})</h2>
		<IncidentCards
			incidents={data.incidents}
			correctHref={(incident) =>
				keepOrigin(
					resolve('/(app)/despachos/[id]/novedad/[incidentId]', {
						id,
						incidentId: String(incident.id)
					})
				)}
			reverseMessage={form?.reverseMessage}
		/>
	{/if}

	{#if nextStatus}
		{@const to = nextStatus}
		<div class="screen__action">
			<Button size="xl" type="button" disabled={isOffline} onclick={() => startAdvance(to)}>
				Marcar como {ORDER_STATUS_LABELS[to]}
			</Button>
		</div>
	{/if}
</Screen>

<PrototypeSwitcher
	variants={[
		{ key: 'A', name: 'Hilo en la página' },
		{ key: 'B', name: 'Resumen y hoja' },
		{ key: 'C', name: 'Bitácora al final' }
	]}
/>

{#if nextStatus}
	<Modal
		bind:open={isAdvanceOpen}
		title="¿Marcar el pedido #{order.id} como {ORDER_STATUS_LABELS[nextStatus]}?"
		body="No se puede deshacer."
	>
		<form id="advance" method="POST" action="?/avanzar" use:enhance={closeOnSuccess}>
			<input type="hidden" name="status" value={nextStatus} />
			<Field
				label="Nota (opcional)"
				id="advance-note"
				hint="Se agrega a las notas internas del pedido."
				error={form?.advanceMessage}
			>
				<textarea
					class="note-input"
					id="advance-note"
					name="notes"
					rows="3"
					placeholder="Ej. Recibió el celador. Cobré $20.000"
					aria-invalid={form?.advanceMessage ? 'true' : undefined}
					bind:value={note}></textarea>
			</Field>
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isAdvanceOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="advance" size="md">Confirmar</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	p {
		margin: 0;
	}

	.badges {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	.lead-notice {
		margin-bottom: var(--space-8);
	}

	.modified__title {
		display: block;
		margin-bottom: var(--space-1);
		font-size: var(--text-base);
	}

	.client {
		margin-bottom: var(--space-2);
	}

	.address {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		line-height: 1.35;
		color: var(--link);
		text-align: left;
	}

	.address > span {
		color: var(--text-body);
	}

	.reach :global(.reach-lines__value) {
		font-size: var(--text-base);
	}

	.address .meta {
		display: block;
		font-weight: var(--weight-regular);
	}

	.delivery-address {
		margin: var(--space-3) 0 var(--space-8);
	}

	.notes {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		padding-top: var(--space-6);
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.notes__label {
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.notes__text {
		margin-top: var(--space-1);
		font-size: var(--text-base);
		line-height: 1.4;
	}

	.notes + .section-title {
		margin-top: var(--space-9);
	}

	.detail-list .meta {
		display: block;
	}

	/* The whole name is the hit area, 48px tall like every control here. */
	.line__check {
		display: flex;
		flex: 1;
		gap: var(--space-6);
		align-items: center;
		align-self: stretch;
		cursor: pointer;
	}

	.line__check input {
		flex: none;
		width: 20px;
		height: 20px;
		margin: 0;
		accent-color: var(--neutral-800);
	}

	/* Done lines step back, so what's left to count stands out. */
	.line--ticked {
		color: var(--text-secondary);
	}

	.balance-note {
		margin-top: var(--space-4);
	}

	.note-input {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		resize: vertical;
		outline: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.note-input:focus-visible {
		border-color: var(--border-strong);
	}
</style>
