<script lang="ts">
	/* eslint-disable -- PROTOTYPE #770, never merged */
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge, { QUOTE_STATE_TONES } from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatLongDay, getInstantDate } from '$lib/datetime';
	import { formatPesos, formatShare } from '$lib/format';
	import { QUOTE_STATE_LABELS, TRANSPORTED_BY_LABELS } from '$lib/labels';
	import ReachLines from '../../ReachLines.svelte';
	import type { PageProps } from './$types';
	import PrototypeActionRow, {
		PROTO_VARIANTS,
		type ProtoAction,
		type ProtoVariant
	} from '../../PrototypeActionRow.svelte';
	import PrototypeSwitcher from '../../PrototypeSwitcher.svelte';

	// The order detail's order without its trips or its money: client, event, validity, notes,
	// products, totals. «Editar» and «Convertir en pedido» show while it can be edited: an expired
	// quote is converted by renewing it first, and the conversion page says why.
	let { data }: PageProps = $props();

	const quote = $derived(data.quote);
	const id = $derived(String(quote.id));
	const isOpen = $derived(null === quote.allows.edit);

	// PROTOTYPE #770
	const protoVariant = $derived(page.url.searchParams.get('variant') as ProtoVariant | null);
	const protoActions = $derived.by(() => {
		const list: ProtoAction[] = [];
		const add = (action: ProtoAction | false) => action && list.push(action);
		add({
			icon: 'printer',
			label: 'Imprimir',
			short: 'Imprimir',
			href: resolve('/(app)/cotizaciones/[id]/impresion', { id })
		});
		add({
			icon: 'clock',
			label: 'Historial',
			short: 'Historial',
			href: resolve('/(app)/cotizaciones/[id]/historial', { id })
		});
		const token = data.publicToken;
		add(
			!!token && {
				icon: 'copy',
				label: 'Copiar enlace del cliente',
				short: 'Enlace',
				onclick: () => copyClientLink(token)
			}
		);
		add(
			isOpen && {
				icon: 'edit',
				label: 'Editar',
				short: 'Editar',
				href: resolve('/(app)/cotizaciones/[id]/editar', { id })
			}
		);
		add({
			icon: 'plus',
			label: 'Duplicar',
			short: 'Duplicar',
			rare: true,
			href: `${resolve('/cotizaciones/nueva')}?desde=${id}`
		});
		add(
			isOpen && {
				icon: 'check',
				label: 'Convertir en pedido',
				short: 'Convertir',
				primary: true,
				href: `${resolve('/pedidos/nuevo')}?cotizacion=${id}`
			}
		);
		return list;
	});

	// «Copiar enlace del cliente», in every state: the link is copied, never shown; the notice clears
	// itself. An expired quote's link opens «ya no está disponible»; a converted one's, its order.
	let copyNotice = $state<string | null>(null);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	async function copyClientLink(token: string) {
		const link = new URL(resolve('/mi-cotizacion/[token]', { token }), page.url.origin);
		try {
			await navigator.clipboard.writeText(link.href);
			copyNotice = 'Enlace copiado';
		} catch {
			copyNotice = 'No se pudo copiar el enlace';
		}
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copyNotice = null), 3000);
	}
</script>

<svelte:head>
	<title>Cotización #{quote.id} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cotización #{quote.id}" backHref={resolve('/cotizaciones')}>
			{#snippet actions()}
				{#if 'D' === protoVariant}
					<Badge tone={QUOTE_STATE_TONES[quote.state]}>{QUOTE_STATE_LABELS[quote.state]}</Badge>
					<PrototypeActionRow actions={protoActions} variant="D" />
				{:else if !protoVariant}
					<IconButton
						icon="printer"
						label="Imprimir"
						href={resolve('/(app)/cotizaciones/[id]/impresion', { id })}
					/>
					<IconButton
						icon="file"
						label="Historial"
						href={resolve('/(app)/cotizaciones/[id]/historial', { id })}
					/>
					{#if data.publicToken}
						{@const token = data.publicToken}
						<IconButton
							icon="copy"
							label="Copiar enlace del cliente"
							onclick={() => copyClientLink(token)}
						/>
					{/if}
				{/if}
			{/snippet}
			{#if 'D' !== protoVariant}
				<Badge tone={QUOTE_STATE_TONES[quote.state]}>{QUOTE_STATE_LABELS[quote.state]}</Badge>
			{/if}
		</ScreenHeader>
	{/snippet}

	{#if protoVariant && 'D' !== protoVariant}
		<PrototypeActionRow actions={protoActions} variant={protoVariant} />
	{/if}
	<PrototypeSwitcher variants={PROTO_VARIANTS} />

	<!-- Set by the quote form's redirect after a save. -->
	{#if page.url.searchParams.has('guardado')}
		<div class="lead-notice"><Notice tone="success">Cotización guardada con éxito</Notice></div>
	{/if}

	{#if null !== quote.orderId}
		<div class="lead-notice">
			<Notice tone="info">
				Convertida en el pedido
				<a href={resolve('/(app)/pedidos/[id]', { id: String(quote.orderId) })}>#{quote.orderId}</a>
			</Notice>
		</div>
	{/if}

	<h2 class="section-title client">{quote.client.name}</h2>
	<div class="reach">
		<ReachLines phone={quote.client.phone} whatsapp={quote.client.whatsapp} />
	</div>

	<h2 class="section-title">Evento</h2>
	<ul class="detail-list">
		<li>
			<span>Fecha del evento</span>
			<span>{null === quote.eventDate ? 'Sin fecha' : formatLongDay(quote.eventDate)}</span>
		</li>
		{#if quote.address1}
			<li class="detail-list__row--plain">
				<span>Lugar del evento</span>
				<span class="place">
					<a
						href="https://www.google.com/maps/search/?api=1&query={encodeURIComponent(
							quote.address1
						)}"
						target="_blank"
						rel="noopener">{quote.address1}</a
					>
					{#if quote.address2}<span class="meta">{quote.address2}</span>{/if}
				</span>
			</li>
		{/if}
		<li class="detail-list__row--plain">
			<span>Quién transporta</span><span>{TRANSPORTED_BY_LABELS[quote.transportedBy]}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Días cobrados</span><span>{quote.rentalDays}</span>
		</li>
	</ul>

	<h2 class="section-title">Vigencia</h2>
	<ul class="detail-list">
		<li class="detail-list__row--plain">
			<span>Fecha</span><span>{formatLongDay(getInstantDate(quote.createdAt))}</span>
		</li>
		<li><span>Válida hasta</span><span>{formatLongDay(quote.validUntil)}</span></li>
	</ul>

	{#if quote.notes}
		<h2 class="section-title">Notas</h2>
		<p class="notes">{quote.notes}</p>
	{/if}

	<h2 class="section-title">Productos ({quote.items.length})</h2>
	<ul class="detail-list">
		{#each quote.items as item (item.product_id)}
			<li>
				<span>
					{item.qty} × {item.name}
					<span class="meta"
						>Lista {formatPesos(item.list_price)} · Cobrado {formatPesos(item.unit_price)}</span
					>
					<!-- It stays on the quote and on the order converting it makes; only «Duplicar» drops it. -->
					{#if quote.inactiveProductIds.includes(item.product_id)}
						<span class="meta">Producto inactivo</span>
					{/if}
				</span>
				<span>{formatPesos(item.line_total)}</span>
			</li>
		{/each}
	</ul>

	<h2 class="section-title">Totales</h2>
	<ul class="detail-list">
		<li class="detail-list__row--plain">
			<span>Subtotal</span><span>{formatPesos(quote.itemsTotal)}</span>
		</li>
		<li class="detail-list__row--plain">
			{#if 0 === quote.discount}
				<span>Descuento</span><span>{formatPesos(0)}</span>
			{:else}
				<span>Descuento ({formatShare(quote.discount, quote.itemsTotal)})</span>
				<span>−{formatPesos(quote.discount)}</span>
			{/if}
		</li>
		<li class="detail-list__row--plain">
			<span>Transporte</span>
			<span>{null === quote.transportCost ? 'Por acordar' : formatPesos(quote.transportCost)}</span>
		</li>
		<li class="detail-list__row--strong">
			<span>{null === quote.transportCost ? 'Total sin transporte' : 'Total'}</span>
			<span>{formatPesos(quote.quoteTotal)}</span>
		</li>
	</ul>

	<!-- «Convertir en pedido», the main one, last. -->
	{#if protoVariant}
		{#if 'A' === protoVariant && isOpen}
			<div class="screen__action">
				<Button href="{resolve('/pedidos/nuevo')}?cotizacion={id}">Convertir en pedido</Button>
			</div>
		{/if}
	{:else}
		<div class="screen__action">
			{#if isOpen}
				<Button variant="secondary" href={resolve('/(app)/cotizaciones/[id]/editar', { id })}>
					Editar
				</Button>
			{/if}
			<Button variant="secondary" href="{resolve('/cotizaciones/nueva')}?desde={id}"
				>Duplicar</Button
			>
			{#if isOpen}
				<Button href="{resolve('/pedidos/nuevo')}?cotizacion={id}">Convertir en pedido</Button>
			{/if}
		</div>
	{/if}

	{#if copyNotice}
		<p class="copy-notice" role="status">{copyNotice}</p>
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.lead-notice {
		margin-bottom: var(--space-8);
	}

	.client {
		margin-bottom: var(--space-2);
	}

	.reach {
		margin-bottom: var(--space-11);
	}

	.place {
		text-align: right;
	}

	.notes {
		font-size: var(--text-base);
		line-height: 1.4;
	}

	.notes + .section-title {
		margin-top: var(--space-9);
	}

	.detail-list .meta {
		display: block;
	}

	/* As on the order detail: sticks to the bottom of the scrolling body, above the bottom bar. */
	.copy-notice {
		position: sticky;
		bottom: 0;
		padding: var(--space-6) var(--space-7);
		margin-top: var(--space-8);
		font: var(--weight-semibold) var(--text-base) / 1.3 var(--font-sans);
		color: var(--surface-card);
		text-align: center;
		background: var(--text-body);
		border-radius: var(--radius-input);
		box-shadow: var(--shadow-dialog);
	}
</style>
