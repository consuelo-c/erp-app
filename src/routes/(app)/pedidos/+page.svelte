<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge, { ORDER_STATUS_TONES } from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import NotesMark from '$lib/components/NotesMark.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Field from '$lib/components/Field.svelte';
	import ListSearchForm from '$lib/components/ListSearchForm.svelte';
	import Pagination from '$lib/components/Pagination.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import ActionMenu from '$lib/components/ActionMenu.svelte';
	import PrototypeSwitcher from '$lib/components/PrototypeSwitcher.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatLongDay } from '$lib/datetime';
	import { formatPesos } from '$lib/format';
	import { DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS } from '$lib/labels';
	import type { OrderSummary } from '$lib/server/services/orders';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/* eslint-disable id-length -- prototype variant keys */
	const VARIANTS: Record<string, string> = {
		A: 'today: bottom buttons',
		B: 'small outlined, title row',
		C: 'small yellow, title row',
		D: 'round + on phone, label on desktop',
		E: 'text link + menu',
		F: 'D on every width, 60% yellow, 20ch max'
	};
	/* eslint-enable id-length */
	const SEARCHES = {
		'1': 'today: grey, yellow when changed',
		'2': 'green outline',
		'3': 'green tint fill',
		'4': 'yellow outline',
		'5': 'ink 2px outline',
		'6': 'green outline; yellow fill + green outline when changed'
	};
	function readParameter(name: string, fallback: string): string {
		try {
			return page.url.searchParams.get(name) ?? fallback;
		} catch {
			return fallback;
		}
	}
	const variant = $derived(readParameter('variant', 'A'));
	const search = $derived(readParameter('search', '1'));
	let isBrowser = $state(false);
	onMount(() => {
		isBrowser = true;
	});

	const filters = $derived(data.filters);

	const isFiltered = $derived(
		[filters.text, filters.from, filters.to, filters.hasIncident].some(
			(value) => undefined !== value
		)
	);
	const countLabel = $derived.by(() => {
		const count = `${data.total} ${1 === data.total ? 'pedido' : 'pedidos'}`;
		return 1 < data.pageCount ? `${count} · página ${filters.page} de ${data.pageCount}` : count;
	});
	const isEmpty = $derived(!isFiltered && 0 === data.orders.length);

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}
</script>

<svelte:head>
	<title>Pedidos · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badges(order: OrderSummary)}
	<span class="badges">
		<Badge tone={ORDER_STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
		{#if order.hasIncident}
			<Badge tone="error">Con novedad</Badge>
		{/if}
		{#if order.hasNotes}<NotesMark />{/if}
	</span>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pedidos">
			{#snippet actions()}
				{#if 'B' === variant}
					<a class="proto-b" href={resolve('/cotizaciones/nueva')}>
						<Icon name="plus" /> Nueva cotización
					</a>
				{:else if 'C' === variant}
					<a class="proto-c" href={resolve('/cotizaciones/nueva')}>
						<Icon name="plus" /> Nueva cotización
					</a>
				{:else if 'D' === variant}
					<a class="proto-d" href={resolve('/cotizaciones/nueva')} aria-label="Nueva cotización">
						<Icon name="plus" /><span>Nueva cotización</span>
					</a>
				{:else if 'F' === variant}
					<a class="proto-f" href={resolve('/cotizaciones/nueva')}>
						<Icon name="plus" /><span>Nueva cotización</span>
					</a>
				{:else if 'E' === variant}
					<a class="proto-e" href={resolve('/cotizaciones/nueva')}>
						<Icon name="plus" /> Nueva cotización
					</a>
					<ActionMenu
						actions={[{ label: 'Ver cotizaciones', icon: 'file', href: resolve('/cotizaciones') }]}
					/>
				{/if}
			{/snippet}
		</ScreenHeader>
		{#if 'A' !== variant}
			<p class="meta proto-origin">Un pedido se crea al convertir una cotización.</p>
		{/if}
	{/snippet}

	<div class="proto-search-{search}">
		{#if isEmpty}
			<div class="empty">
				<p>Aún no hay pedidos.</p>
			</div>
		{:else}
			<ListSearchForm
				dates={{ from: filters.from, to: filters.to }}
				text={{
					label: 'Nombre, teléfono, usuario (WA) o número',
					placeholder: 'Ej. Restrepo, 310 442 o 604',
					value: filters.text
				}}
			>
				{#snippet fields()}
					<Field label="Novedad" id="search-novedad">
						<Chip
							id="search-novedad"
							name="novedad"
							value="1"
							label="Solo con novedad"
							checked={true === filters.hasIncident}
						/>
					</Field>
				{/snippet}
			</ListSearchForm>
			<p class="meta count">{countLabel}</p>

			{#if 0 === data.orders.length}
				<div class="none">
					<p>Ningún pedido coincide con estos filtros.</p>
					<Button variant="secondary" inline href="{resolve('/pedidos')}?desde=&hasta=">
						Ver todos
					</Button>
				</div>
			{:else}
				<div class="phone-only">
					{#each data.orders as order (order.id)}
						<Card href={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}>
							{#snippet head()}
								<b>#{order.id}</b>
								{@render badges(order)}
							{/snippet}
							<p class="meta">{order.clientName} · {formatLongDay(order.eventDate)}</p>
							<p class="meta">{DELIVERY_METHOD_LABELS[order.deliveryMethod]}</p>
							<div class="card__amounts">
								<span class="card__amount">{formatPesos(order.orderTotal)}</span>
								{#if null !== order.receivableId}
									<span class="meta">CC Nº {order.receivableId}</span>
								{:else if 0 !== order.balanceDue}
									<span class="meta">Saldo {formatPesos(order.balanceDue)}</span>
								{/if}
							</div>
						</Card>
					{/each}
				</div>

				<table class="table desktop-only">
					<thead>
						<tr>
							<th>#</th>
							<th>Cliente</th>
							<th>Evento</th>
							<th>Estado</th>
							<th>Método de entrega</th>
							<th class="num">Total</th>
							<th class="num">Saldo</th>
						</tr>
					</thead>
					<tbody>
						{#each data.orders as order (order.id)}
							<tr>
								<td>
									<a
										class="row-link"
										href={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}
									>
										<b>{order.id}</b>
									</a>
								</td>
								<td>{order.clientName}</td>
								<td class="nowrap">{formatLongDay(order.eventDate)}</td>
								<td>{@render badges(order)}</td>
								<td>{DELIVERY_METHOD_LABELS[order.deliveryMethod]}</td>
								<td class="num nowrap"><b>{formatPesos(order.orderTotal)}</b></td>
								<td class="num nowrap balance">
									{#if null !== order.receivableId}
										CC Nº {order.receivableId}
									{:else if 0 !== order.balanceDue}
										{formatPesos(order.balanceDue)}
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>

				<div class="pages">
					<Pagination current={filters.page} count={data.pageCount} href={pageHref} />
				</div>
			{/if}
		{/if}
	</div>

	{#if 'A' === variant}
		<div class="screen__action">
			<p class="meta origin">Un pedido se crea al convertir una cotización.</p>
			<Button variant="secondary" href={resolve('/cotizaciones')}>Ver cotizaciones</Button>
			<Button href={resolve('/cotizaciones/nueva')}>Nueva cotización</Button>
		</div>
	{/if}
</Screen>

{#if isBrowser}
	<PrototypeSwitcher
		axes={[
			{ param: 'variant', keys: Object.keys(VARIANTS), names: VARIANTS },
			{ param: 'search', keys: Object.keys(SEARCHES), names: SEARCHES }
		]}
	/>
{/if}

<style>
	p {
		margin: 0;
	}

	/* PROTOTYPE (#960) */
	.proto-origin {
		padding: 0
			max(var(--screen-pad-x), calc((100% - var(--content-max-w)) / 2 + var(--screen-pad-x)));
		margin: calc(-1 * var(--space-4)) 0 var(--space-6);
	}

	.proto-b,
	.proto-c,
	.proto-d,
	.proto-e {
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		font: var(--weight-semibold) var(--text-sm) / 1.2 var(--font-sans);
		color: var(--text-body);
		white-space: nowrap;
		text-decoration: none;
	}

	.proto-b :global(svg),
	.proto-c :global(svg),
	.proto-e :global(svg) {
		width: 1.1em;
		height: 1.1em;
	}

	.proto-b {
		min-height: 2.25rem;
		padding: var(--space-3) var(--space-6);
		border: var(--border-w) solid var(--action-secondary-border);
		border-radius: var(--radius-round);
	}

	.proto-c {
		min-height: 2.25rem;
		padding: var(--space-3) var(--space-6);
		background: var(--action-primary-bg);
		border-radius: var(--radius-input);
	}

	.proto-d {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		color: var(--action-primary-fg);
		background: var(--action-primary-bg);
		border-radius: var(--radius-round);
	}

	.proto-d span {
		display: none;
	}

	.proto-e {
		padding: var(--space-3) 0;
		text-decoration: underline;
		text-underline-offset: 0.25em;
	}

	.proto-f {
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		max-width: 100%;
		height: 2.25rem;
		padding: 0 var(--space-6);
		font: var(--weight-semibold) var(--text-sm) / 1.2 var(--font-sans);
		color: var(--action-primary-fg);
		text-decoration: none;
		background: color-mix(in srgb, var(--action-primary-bg) 60%, transparent);
		border-radius: var(--radius-input);
	}

	@media (hover: hover) {
		.proto-f:hover {
			background: var(--action-primary-bg);
		}
	}

	.proto-f span {
		max-width: 20ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.proto-f :global(svg) {
		flex: none;
		width: 1.1em;
		height: 1.1em;
	}

	.proto-search-6 :global(.search-form__submit) {
		color: var(--success-fg) !important;
		border: var(--border-w-strong) solid var(--success-fg) !important;
	}

	.proto-search-6 :global(.search-form__submit--changed) {
		color: var(--action-primary-fg) !important;
		background: var(--action-primary-bg) !important;
	}

	.proto-search-2 :global(.search-form__submit:not(.search-form__submit--changed)) {
		color: var(--success-fg) !important;
		border: var(--border-w-strong) solid var(--success-fg) !important;
	}

	.proto-search-3 :global(.search-form__submit:not(.search-form__submit--changed)) {
		color: var(--success-fg) !important;
		background: var(--success-bg) !important;
		border: var(--border-w-strong) solid var(--success-fg) !important;
	}

	.proto-search-4 :global(.search-form__submit:not(.search-form__submit--changed)) {
		background: var(--brand-yellow-tint) !important;
		border: var(--border-w-strong) solid var(--action-primary-bg) !important;
	}

	.proto-search-5 :global(.search-form__submit:not(.search-form__submit--changed)) {
		border: var(--border-w-strong) solid var(--brand-ink) !important;
	}

	.desktop-only {
		display: none;
	}

	.count {
		margin-bottom: var(--space-7);
	}

	.badges {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	.card__amounts {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.card__amount {
		font: var(--weight-bold) var(--text-lg) / 1.3 var(--font-sans);
		font-variant-numeric: tabular-nums;
	}

	.empty,
	.none {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		padding: var(--space-14) 0 var(--space-12);
		text-align: center;
	}

	.pages {
		margin-top: var(--space-8);
	}

	.table {
		width: 100%;
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		line-height: 1.5;
		color: var(--text-secondary);
		text-align: left;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.balance {
		color: var(--text-secondary);
	}

	.nowrap {
		white-space: nowrap;
	}

	.table tbody tr {
		position: relative;
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	@container (width >= 1024px) {
		.phone-only {
			display: none;
		}

		.desktop-only {
			display: block;
		}

		.table.desktop-only {
			display: table;
		}

		.origin {
			margin-right: auto;
		}

		.proto-d {
			display: inline-flex;
			gap: var(--space-3);
			width: auto;
			height: 2.25rem;
			padding: 0 var(--space-6);
			border-radius: var(--radius-input);
		}

		.proto-d span {
			display: inline;
		}

		.proto-d :global(svg) {
			width: 1.1em;
			height: 1.1em;
		}
	}
</style>
