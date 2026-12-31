<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { volverSearch } from '#lib/navigation.ts';
	import { resolve } from '$app/paths';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import MoneyLines from '#lib/components/MoneyLines.svelte';
	import MoneyRows from '#lib/components/MoneyRows.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { formatInstant, formatLongDay, formatShortDay } from '#lib/datetime.ts';
	import { readTripTime, type TripTime } from '#lib/franja.ts';
	import { formatBalance, formatPesos } from '#lib/format.ts';
	import {
		DELIVERY_METHOD_LABELS,
		ORDER_STATUS_LABELS,
		RETURN_METHOD_LABELS
	} from '#lib/labels.ts';
	import { mapsHref } from '#lib/maps.ts';
	import { discountLabel, isOtherProduct, sortLinesByName } from '#lib/orders.ts';
	import type { Incident } from '#lib/server/services/incidents.ts';
	import type { Carrier, OrderDetail } from '#lib/server/services/orders.ts';
	import { singleReach } from '#lib/whatsapp.ts';
	import ClientObservations from './ClientObservations.svelte';
	import IncidentCards from './IncidentCards.svelte';
	import NovedadesTable from './NovedadesTable.svelte';
	import NoteThread from './NoteThread.svelte';
	import PaymentList from './PaymentList.svelte';
	import PaymentNotice from './PaymentNotice.svelte';
	import ReachLines from './ReachLines.svelte';

	type Item = OrderDetail['items'][number];

	interface Props {
		order: OrderDetail;
		orderHref: (orderId: number) => string;
		canOpenReceivables: boolean;
		envelope: { amount: number; employeeId: number } | null;
		incidents: Incident[] | null;
		incidentCards: {
			volver: string;
			reportHref: string | null;
			buttonSize?: 'sm';
			showMoney?: boolean;
		};
		productSubline: 'unit' | 'list';
		isProductsLast?: boolean;
		checklist?: { isTicked: (item: Item) => boolean; toggle: (item: Item) => void };
		pedidos?: { readsCashBook: boolean };
		isAddNoteOpen: boolean;
		addNoteMessage?: string;
		changeNoteMessage?: string;
		isOffline?: boolean;
		leadNotices?: Snippet;
		trailingNotices?: Snippet;
		nextStep?: Snippet;
	}

	let {
		order,
		orderHref,
		canOpenReceivables,
		envelope,
		incidents,
		incidentCards,
		productSubline,
		isProductsLast = false,
		checklist,
		pedidos,
		isAddNoteOpen = $bindable(),
		addNoteMessage,
		changeNoteMessage,
		isOffline = false,
		leadNotices,
		trailingNotices,
		nextStep
	}: Props = $props();

	const delivery = $derived(order.delivery);
	const pickup = $derived(order.pickup);
	const isPickupElsewhere = $derived(
		delivery.address_1 !== pickup.address_1 || delivery.address_2 !== pickup.address_2
	);
	const days = $derived(`${order.rentalDays} ${1 === order.rentalDays ? 'día' : 'días'}`);
	const recordedPayment = $derived(
		order.payments.find((payment) => String(payment.id) === page.url.searchParams.get('pago'))
	);
	const linkedReceivableId = $derived(canOpenReceivables ? order.receivableId : null);
	const productsCount = $derived(
		checklist
			? `${order.items.filter(checklist.isTicked).length} de ${order.items.length} listos`
			: String(order.items.length)
	);
	const incidentMoney = $derived(
		(['depositReceived', 'balance', 'owedToClient'] as const).flatMap((kind) =>
			order.money.rows.filter((row) => kind === row.kind)
		)
	);

	const DEPOSIT_KINDS = ['depositAgreed', 'depositReceived'];
	const totalsRows = $derived(order.money.rows.filter((row) => !DEPOSIT_KINDS.includes(row.kind)));
	const deposit = $derived.by(() => {
		const amountOf = (kind: string) =>
			order.money.rows.find((row) => kind === row.kind)?.amount ?? null;
		const agreed = amountOf('depositAgreed');
		const received = amountOf('depositReceived');
		return null === agreed || null === received
			? null
			: `acordado ${formatBalance(agreed)} · recibido ${formatBalance(received)}`;
	});

	const partyHint = $derived(
		`${incidentMoney
			.map((row) => `${row.label} ${formatBalance(row.amount ?? 0)}`)
			.join(' · ')}. Si no fue el cliente, el depósito no se retiene.`
	);

	function tripWhen(date: string, trip: TripTime): string {
		return `${formatShortDay(date)} · ${readTripTime(trip).text}`;
	}
</script>

{#snippet carrierRow(carrier: Carrier)}
	{@const reach = singleReach(carrier.phone, carrier.whatsapp)}
	<li class="detail-list__row--plain">
		<span>Transportador</span>
		<span>
			{carrier.name}{#if reach}
				·
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an external wa.me link -->
				<a href={reach.href}>{reach.text}</a>{/if}
		</span>
	</li>
{/snippet}

{#snippet lineName(item: Item)}
	<span>
		{item.name} <b>× {item.qty}</b>
		<span class="meta">
			{#if 'unit' === productSubline}
				{formatPesos(item.unit_price)} c/u · {isOtherProduct(item) ? 'una vez' : days}
			{:else}
				Lista {formatPesos(item.list_price)} · Cobrado {formatPesos(item.unit_price)}
			{/if}
		</span>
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

{#snippet products()}
	<h2 class="section-title">Productos ({productsCount})</h2>
	<ul class="detail-list">
		{#each sortLinesByName(order.items) as item (item.product_id)}
			{@const isTicked = checklist?.isTicked(item) ?? false}
			<li class={['detail-list__row--plain', { 'line--ticked': isTicked }]}>
				{#if checklist}
					<label class="line__check">
						<input
							class="tick"
							type="checkbox"
							checked={isTicked}
							onchange={() => checklist.toggle(item)}
						/>
						{@render lineName(item)}
					</label>
				{:else}
					{@render lineName(item)}
				{/if}
				<span>{formatPesos(item.line_total)}</span>
			</li>
		{/each}
	</ul>
{/snippet}

{@render leadNotices?.()}

{#if recordedPayment}
	<div class="lead-notice">
		<PaymentNotice payment={recordedPayment} rows={order.money.rows} {envelope} />
	</div>
{/if}

{#if null !== order.modifiedAfterStagingAt}
	<div class="lead-notice">
		<Notice tone="warning">
			<strong class="notice__title">⚠ Modificado después de separado</strong>
			Se cambió el {formatInstant(order.modifiedAfterStagingAt)}, después de separarlo. Revisa las
			líneas contra lo separado; el cambio está en Historial.
		</Notice>
	</div>
{/if}

{#if order.parentOrderId}
	<div class="lead-notice">
		<Notice tone="info">
			Extensión del pedido
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- orderHref() builds it with resolve() -->
			<a href={orderHref(order.parentOrderId)}>#{order.parentOrderId}</a>
		</Notice>
	</div>
{/if}

{#if null !== order.receivableId}
	<div class="lead-notice">
		<Notice tone="info">
			{#if canOpenReceivables}
				<a
					href="{resolve('/(app)/cuentas-de-cobro/[id]', {
						id: String(order.receivableId)
					})}{volverSearch(page.url)}"
				>
					Cuenta de cobro Nº {order.receivableId}
				</a>
			{:else}
				Cuenta de cobro Nº {order.receivableId}
			{/if}
		</Notice>
	</div>
{/if}

{@render trailingNotices?.()}

<div class={['order-detail', isProductsLast && 'order-detail--products-last']}>
	<div class="order-detail__main">
		<h2 class="section-title client-name">{order.client.name}</h2>
		<div class="reach">
			<ReachLines phone={order.client.phone} whatsapp={order.client.whatsapp} />
		</div>
		<div class="delivery-address">{@render address(delivery.address_1, delivery.address_2)}</div>

		{#if pedidos && order.shortages.length}
			{@const missing = order.shortages.reduce((sum, shortage) => sum + shortage.short, 0)}
			<details class="shortages">
				<summary>
					{`Faltan ${missing} ${1 === missing ? 'producto' : 'productos'} para estas fechas`}
				</summary>
				<ul>
					{#each order.shortages as shortage (shortage.productId)}
						<li>Faltan {shortage.short} {shortage.name}</li>
					{/each}
				</ul>
			</details>
		{/if}

		{#if order.extensions.length}
			<h2 class="section-title">Extensiones</h2>
			<ul class="detail-list">
				{#each order.extensions as extension (extension.id)}
					<li>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- orderHref() builds it with resolve() -->
						<a href={orderHref(extension.id)}>
							#{extension.id} · {formatShortDay(extension.deliveryDate)} – {formatShortDay(
								extension.pickupDate
							)}
						</a>
						<Badge tone={ORDER_STATUS_TONES[extension.status]}>
							{ORDER_STATUS_LABELS[extension.status]}
						</Badge>
					</li>
				{/each}
			</ul>
		{/if}

		<h2 class="section-title">Evento</h2>
		<ul class="detail-list">
			<li><span>Fecha del evento</span><span>{formatLongDay(order.eventDate)}</span></li>
		</ul>

		<ClientObservations observations={order.observations} />

		<h2 class="section-title">Entrega y recogida</h2>
		<ul class="detail-list">
			<li>
				<span>↑ Entrega</span><span class={{ franja: readTripTime(delivery).isFranja }}>
					{tripWhen(order.deliveryDate, delivery)}
				</span>
			</li>
			<li class="detail-list__row--plain">
				<span>Método de entrega</span><span>{DELIVERY_METHOD_LABELS[delivery.method]}</span>
			</li>
			{#if delivery.carrier}
				{@render carrierRow(delivery.carrier)}
			{/if}
			<li>
				<span>↓ Recogida</span><span class={{ franja: readTripTime(pickup).isFranja }}>
					{tripWhen(order.pickupDate, pickup)}
				</span>
			</li>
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

		<div class="order-detail__products">{@render products()}</div>

		{#if incidents}
			<NovedadesTable {order} {incidents} canReport />
		{/if}
		{#if false}
			<h2 class="section-title" id="novedades">Novedades ({incidents?.length})</h2>
			{#if incidentCards.showMoney}
				<p class="meta incidents__money">
					{incidentMoney.map((row) => `${row.label} ${formatBalance(row.amount ?? 0)}`).join(' · ')}
				</p>
			{/if}
			<IncidentCards
				{incidents}
				volver={incidentCards.volver}
				reportHref={incidentCards.reportHref}
				buttonSize={incidentCards.buttonSize}
				{partyHint}
			/>
		{/if}
	</div>

	<aside class="order-detail__side">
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
			<MoneyRows rows={totalsRows} {linkedReceivableId} />
			{#if deposit}
				<li class="detail-list__row--plain deposit"><span>Depósito</span><span>{deposit}</span></li>
			{/if}
		</ul>
		<MoneyLines
			order={{
				status: order.status,
				receivableId: order.receivableId,
				toCollect: order.money.toCollect,
				depositPending: order.money.concepts.SECURITY_DEPOSIT.pending,
				depositToReturn: order.money.depositToReturn
			}}
		/>

		{#if pedidos}
			<h2 class="section-title payments__heading">Pagos</h2>
			<div class="payments">
				<PaymentList payments={order.payments} readsCashBook={pedidos.readsCashBook} />
			</div>
		{/if}

		<NoteThread
			notes={order.notes}
			bind:isAddOpen={isAddNoteOpen}
			addMessage={addNoteMessage}
			changeMessage={changeNoteMessage}
			{isOffline}
		/>

		<div class="order-detail__step">{@render nextStep?.()}</div>
	</aside>
</div>

<style>
	p {
		margin: 0;
	}

	.notice__title {
		display: block;
		margin-bottom: var(--space-1);
		font-size: var(--text-base);
	}

	.franja {
		padding-inline: var(--space-2);
		color: var(--message-info-fg);
		background: var(--message-info-bg);
		border-radius: var(--radius-sm);
	}

	.client-name {
		margin-bottom: var(--space-2);
	}

	.shortages {
		padding: var(--space-5) var(--space-7);
		margin-bottom: var(--space-8);
		color: var(--message-warning-fg);
		background: var(--message-warning-bg);
		border-radius: var(--radius-md);
	}

	.shortages summary {
		display: flex;
		align-items: center;
		min-height: var(--tap-min);
		font-weight: var(--weight-semibold);
		cursor: pointer;
	}

	.shortages ul {
		padding-left: var(--space-8);
		margin: var(--space-3) 0 0;
	}

	.deposit {
		margin-top: var(--space-4);
	}

	.address {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		line-height: 1.35;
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

	.detail-list .meta {
		display: block;
	}

	.line__check {
		display: flex;
		flex: 1;
		gap: var(--space-6);
		align-items: center;
		align-self: stretch;
		cursor: pointer;
	}

	.line--ticked {
		color: var(--text-secondary);
	}

	.incidents__money {
		margin-bottom: var(--space-6);
	}

	.payments__heading {
		padding-top: var(--space-11);
		margin: 0 0 var(--space-5);
	}

	.payments {
		padding-bottom: var(--space-11);
	}
</style>
