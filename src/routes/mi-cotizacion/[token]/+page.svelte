<script lang="ts">
	import ClientMenu from '#lib/components/ClientMenu.svelte';
	import BreBBlock from '#lib/components/BreBBlock.svelte';
	import Button from '#lib/components/Button.svelte';
	import { formatLongDay } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import { sortLinesByName } from '#lib/orders.ts';
	import { CLIENT_TRANSPORTED_BY_LABELS } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const quote = $derived(data.quote);
	const isCancelled = $derived('CANCELLED' === quote.state);
	const previewDescription = $derived(
		quote.eventDate
			? `Evento el ${formatLongDay(quote.eventDate)}`
			: `Válida hasta ${formatLongDay(quote.validUntil)}`
	);
	const isTransportPending = $derived(null === quote.transportCost);
</script>

<svelte:head>
	<title>Cotización #{quote.id} · Banquetes Consuelo C</title>
	<meta property="og:title" content="Tu cotización #{quote.id} · Banquetes Consuelo C" />
	<meta property="og:description" content={previewDescription} />
</svelte:head>

{#if data.menu}
	<ClientMenu items={data.menu} />
{/if}

<h1 class="quote-title">Cotización #{quote.id}</h1>
<p class="quote-client">{quote.clientName}</p>

<ul class="detail-list">
	<li class="detail-list__row--plain">
		<span>Fecha</span><span>{formatLongDay(quote.createdOn)}</span>
	</li>
	<li><span>Válida hasta</span><span>{formatLongDay(quote.validUntil)}</span></li>
</ul>

<h2 class="section-title">Evento</h2>
<ul class="detail-list">
	{#if quote.eventDate}
		<li><span>Fecha del evento</span><span>{formatLongDay(quote.eventDate)}</span></li>
	{/if}
	{#if quote.address1}
		<li class="detail-list__row--plain">
			<span>Lugar del evento</span>
			<span>
				{quote.address1}
				{#if quote.address2}<span class="meta">{quote.address2}</span>{/if}
			</span>
		</li>
	{/if}
	<li class="detail-list__row--plain">
		<span>Entrega</span><span>{CLIENT_TRANSPORTED_BY_LABELS[quote.transportedBy]}</span>
	</li>
</ul>

<h2 class="section-title">Productos ({quote.items.length})</h2>
<p class="meta rental-days">Días cobrados: {quote.rentalDays}</p>
<ul class="detail-list">
	{#each sortLinesByName(quote.items) as item, index (index)}
		<li class="detail-list__row--plain">
			<span>
				{item.name} <b>× {item.qty}</b>
				<span class="meta">
					{formatPesos(item.unit_price)} c/u ·
					{#if item.isChargedOnce}una vez{:else}{quote.rentalDays}
						{1 === quote.rentalDays ? 'día' : 'días'}{/if}
				</span>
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
	{#if quote.discount}
		<li class="detail-list__row--plain">
			<span>Descuento</span><span>−{formatPesos(quote.discount)}</span>
		</li>
	{/if}
	<li class="detail-list__row--plain">
		<span>Transporte</span>
		<span>{null === quote.transportCost ? 'por acordar' : formatPesos(quote.transportCost)}</span>
	</li>
	<li class="detail-list__row--strong">
		<span>{isTransportPending ? 'Total sin transporte' : 'Total'}</span>
		<span>{formatPesos(quote.quoteTotal)}</span>
	</li>
</ul>

{#if !isCancelled}
	<BreBBlock qr={quote.breB.qr} llave={quote.breB.key} />
{/if}

{#if quote.observations}
	<h2 class="section-title">Observaciones</h2>
	<p class="observations">{quote.observations}</p>
{/if}

{#if isCancelled}
	<p class="cancelled" role="status">Esta cotización fue cancelada</p>
{:else}
	<div class="answers">
		<Button variant="outlined" href={data.changesHref} target="_blank" rel="noopener">
			Solicitar cambios
		</Button>
		<Button href={data.confirmHref} target="_blank" rel="noopener">Confirmar cotización</Button>
	</div>
{/if}

{#if data.terms}
	<h2 class="section-title terms-title">Términos y condiciones</h2>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- renderTerms' output: raw HTML escaped, links and images filtered -->
	<div class="prose terms">{@html data.terms}</div>
{/if}

<style>
	.quote-title {
		margin: 36px 0 0;
		font-family: var(--font-serif);
		font-size: var(--text-3xl);
		font-weight: 600;
	}

	.quote-client {
		margin: var(--space-2) 0 var(--section-gap);
		font-size: var(--text-lg);
		font-weight: var(--weight-semibold);
	}

	.detail-list .meta {
		display: block;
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

	.cancelled {
		margin: var(--space-11) 0 0;
		font-size: var(--text-lg);
		font-weight: var(--weight-bold);
		text-align: center;
	}

	.answers {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-4);
		margin-top: var(--space-11);
	}

	@media print {
		.answers {
			display: none;
		}
	}

	.terms-title {
		margin-top: var(--space-11);
	}

	.terms {
		padding-top: var(--space-6);
		font-size: var(--text-base);
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.terms :global(h2) {
		font-size: var(--text-xl);
	}

	.terms :global(h3) {
		font-size: var(--text-lg);
	}

	@container (width >= 1024px) {
		.quote-title {
			margin-top: 44px;
			font: var(--type-screen-title);
		}
	}
</style>
