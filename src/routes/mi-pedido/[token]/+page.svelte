<script lang="ts">
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import BreBBlock from '#lib/components/BreBBlock.svelte';
	import MoneyRows from '#lib/components/MoneyRows.svelte';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import { formatLongDay } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import { sortLinesByName } from '#lib/orders.ts';
	import {
		CLIENT_MONEY_ROW_LABELS,
		CLIENT_DELIVERY_METHOD_LABELS,
		CLIENT_RETURN_METHOD_LABELS,
		ORDER_STATUS_LABELS
	} from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const order = $derived(data.order);
	const PROTO_TERMS =
		'<h2>Alquiler</h2><p>' +
		'El cliente recibe los productos contados y en buen estado, y los devuelve igual en la fecha acordada. Los productos rotos, perdidos o muy sucios se cobran a precio de reposición, y ese valor se descuenta del depósito de garantía. Si el daño supera el depósito, la diferencia se paga antes de la recogida. '.repeat(
			3
		) +
		'</p><h2>Pagos</h2><p>' +
		'El pedido se confirma con el anticipo. El saldo se paga antes de la entrega, por Bre-B o en efectivo al conductor. El depósito se devuelve en los cinco días hábiles siguientes a la recogida, por el mismo medio en que se pagó. '.repeat(
			2
		) +
		'</p>';
	const PROTO_OBS =
		'Entregar por la portería de servicio, no por la principal. El salón queda en el segundo piso y hay ascensor de carga hasta las 6 p. m. Llamar a Doña Gloria al llegar; ella recibe y firma la planilla.';
	const terms = $derived(data.terms || PROTO_TERMS);
	const observations = $derived(order.observations || PROTO_OBS);
</script>

<PrototypeSwitcher
	prefix="cliente"
	variants={[
		{ key: 'Hoy', name: 'today' },
		{ key: 'A', name: 'terms capped at about 70 characters' },
		{ key: 'B', name: 'terms at body size' },
		{ key: 'C', name: 'narrower page, 560px' }
	]}
/>

<svelte:head>
	<title>Pedido #{order.id} · Banquetes Consuelo C</title>
	<meta property="og:title" content="Tu pedido #{order.id} · Banquetes Consuelo C" />
	<meta property="og:description" content="Evento el {formatLongDay(order.eventDate)}" />
</svelte:head>

<div class="order-head">
	<h1 class="order-head__title">Pedido #{order.id}</h1>
	<Badge tone={ORDER_STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
</div>
<p class="order-client">{order.clientName}</p>

<h2 class="section-title">Evento</h2>
<ul class="detail-list">
	<li><span>Fecha del evento</span><span>{formatLongDay(order.eventDate)}</span></li>
</ul>

<div class="trips">
	<div>
		<h2 class="section-title">Entrega</h2>
		<ul class="detail-list">
			<li class="detail-list__row--plain">
				<span>Dirección</span>
				<span>
					{order.delivery.address_1}
					{#if order.delivery.address_2}<span class="meta">{order.delivery.address_2}</span>{/if}
				</span>
			</li>
			<li class="detail-list__row--plain">
				<span>Forma de entrega</span>
				<span>{CLIENT_DELIVERY_METHOD_LABELS[order.delivery.method]}</span>
			</li>
		</ul>
	</div>
	<div>
		<h2 class="section-title">Recogida</h2>
		<ul class="detail-list">
			<li class="detail-list__row--plain">
				<span>Forma de recogida</span>
				<span>{CLIENT_RETURN_METHOD_LABELS[order.pickup.method]}</span>
			</li>
		</ul>
	</div>
</div>

<h2 class="section-title">Productos ({order.items.length})</h2>
<p class="meta rental-days">Días cobrados: {order.rentalDays}</p>
<ul class="detail-list">
	{#each sortLinesByName(order.items) as item, index (index)}
		<li class="detail-list__row--plain">
			<span>
				{item.name} <b>× {item.qty}</b>
				<span class="meta">
					{formatPesos(item.unit_price)} c/u ·
					{#if item.isChargedOnce}una vez{:else}{order.rentalDays}
						{1 === order.rentalDays ? 'día' : 'días'}{/if}
				</span>
			</span>
			<span>{formatPesos(item.line_total)}</span>
		</li>
	{/each}
</ul>

<h2 class="section-title">Totales</h2>
<ul class="detail-list">
	<li class="detail-list__row--plain">
		<span>Subtotal</span><span>{formatPesos(order.itemsTotal)}</span>
	</li>
	{#if order.discount}
		<li class="detail-list__row--plain">
			<span>Descuento</span><span>−{formatPesos(order.discount)}</span>
		</li>
	{/if}
	<li class="detail-list__row--plain">
		<span>Transporte</span><span>{formatPesos(order.transportCost)}</span>
	</li>
	<MoneyRows rows={order.money.rows} labels={CLIENT_MONEY_ROW_LABELS} credit />
</ul>

<BreBBlock qr={order.breB.qr} llave={order.breB.key} />

{#if observations}
	<h2 class="section-title">Observaciones</h2>
	<p class="observations">{observations}</p>
{/if}

{#if terms}
	<h2 class="section-title terms-title">Términos y condiciones</h2>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- renderTerms' output: raw HTML escaped, links and images filtered -->
	<div class="prose terms">{@html terms}</div>
{/if}

<style>
	.order-head {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
		margin-top: 36px;
	}

	.order-head__title {
		margin: 0;
		font-size: var(--text-3xl);
		font-weight: var(--weight-bold);
	}

	.order-client {
		margin: var(--space-2) 0 var(--section-gap);
		font-size: var(--text-lg);
		font-weight: var(--weight-semibold);
	}

	.detail-list .meta {
		display: block;
	}

	.trips > div,
	.trips + .section-title {
		margin-top: var(--space-9);
	}

	.rental-days {
		margin: calc(-1 * var(--space-2)) 0 var(--space-4);
	}

	.observations {
		margin: 0;
		font-size: var(--text-base);
		line-height: 1.4;
		white-space: pre-line;
	}

	.terms-title {
		margin-top: var(--space-9);
	}

	.terms {
		padding-top: var(--space-6);
		font-size: var(--text-sm);
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.terms :global(h2) {
		font-size: var(--text-md);
	}

	.terms :global(h3) {
		font-size: var(--text-sm);
	}

	@container (width >= 1024px) {
		.order-head {
			margin-top: 44px;
		}

		.order-head__title {
			font-size: 24px;
		}

		.trips {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			gap: 0 var(--space-14);
		}
	}
</style>
