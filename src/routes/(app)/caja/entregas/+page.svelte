<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BottomSheet from '$lib/components/BottomSheet.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Pagination from '$lib/components/Pagination.svelte';
	import PrototypeSwitcher from '$lib/components/PrototypeSwitcher.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import SearchButton from '$lib/components/SearchButton.svelte';
	import Select from '$lib/components/Select.svelte';
	import { addDays, formatLongDay, formatPeriod, getTodaysDate, getWeekStart } from '$lib/datetime';
	import { formatBalance, formatPesos } from '$lib/format';
	import type { HandoverListRow } from '$lib/server/services/cash-handovers';
	import type { PageProps } from './$types';

	// Who holds what now, on top, each opening their tab; below, every entrega in the range, cards on
	// a phone and a table from 1024px, with a totals row over every match. The filters in a sheet on
	// a phone and under a toggle on a desktop, both a GET form, so a filtered list is a URL.
	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const weekStart = getWeekStart(getTodaysDate());
	const isThisWeek = $derived(weekStart === filters.from && addDays(weekStart, 6) === filters.to);
	const personName = $derived(
		data.people.find(({ employeeId }) => employeeId === filters.person)?.name
	);

	// What narrows the list beyond this week, as the screen reads it.
	const applied = $derived(
		[!isThisWeek && 'Fechas', personName && `Persona: ${personName}`].filter(
			(piece) => 'string' === typeof piece
		)
	);
	const countLabel = $derived.by(() => {
		const count = `${data.count} ${1 === data.count ? 'entrega' : 'entregas'}`;
		const period = formatPeriod(filters.from, filters.to);
		const pages = 1 < data.pageCount ? ` · página ${filters.page} de ${data.pageCount}` : '';
		return `${period} · ${count}${pages}`;
	});

	// PROTOTYPE (#796), throwaway: where «Buscar» and the count sit against «Por entregar ahora».
	const VARIANTS = {
		['A']: 'Buscar arriba, resumen debajo',
		['B']: 'Lista primero, resumen al final',
		['C']: 'Resumen en fichas bajo Buscar'
	};
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const holdingTotal = $derived(
		data.holding.reduce((sum, person) => sum + Math.max(0, person.pending) + person.depositsHeld, 0)
	);

	let isSheetOpen = $state(false);
	let areFiltersShown = $state(false);

	// Another page of the same filters.
	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}

	function submitOnChange(event: Event & { currentTarget: HTMLFormElement }) {
		event.currentTarget.requestSubmit();
	}

	function receiverName(handover: HandoverListRow): string {
		return handover.receiver ?? 'Caja';
	}

	function hasDetail(handover: HandoverListRow): boolean {
		return 0 < handover.orderIds.length || null !== handover.note;
	}
</script>

<svelte:head>
	<title>Entregas de efectivo · Banquetes Consuelo C</title>
</svelte:head>

{#snippet fields(prefix: string)}
	<div class="filters">
		<Field label="Desde" id="{prefix}desde">
			<Input id="{prefix}desde" name="desde" type="date" value={filters.from} />
		</Field>
		<Field label="Hasta" id="{prefix}hasta">
			<Input id="{prefix}hasta" name="hasta" type="date" value={filters.to} />
		</Field>
		<Field label="Persona" id="{prefix}persona">
			<Select id="{prefix}persona" name="persona" value={String(filters.person ?? '')}>
				<option value="">Todas</option>
				{#each data.people as person (person.employeeId)}
					<option value={String(person.employeeId)}>{person.name}</option>
				{/each}
			</Select>
		</Field>
	</div>
{/snippet}

<!-- «Depósitos $350.000 · #1061, #1063», each order a link, and the note. -->
{#snippet detail(handover: HandoverListRow)}
	{#if 0 < handover.orderIds.length}
		<span class="meta">
			Depósitos {formatPesos(handover.depositsAmount)} ·
			{#each handover.orderIds as orderId, index (orderId)}{#if 0 < index},
				{/if}<a href={resolve('/(app)/pedidos/[id]', { id: String(orderId) })}>#{orderId}</a>{/each}
		</span>
	{/if}
	{#if null !== handover.note}
		<span class="meta">«{handover.note}»</span>
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Entregas de efectivo" />
	{/snippet}

	{#if 'A' === variant}
		{@render toolbar()}
		{@render holding()}
		<h2 class="section-title">Entregas</h2>
		{@render list()}
	{:else if 'B' === variant}
		{@render toolbar()}
		{@render list()}
		<h2 class="section-title holding-after">Por entregar ahora</h2>
		{@render holdingRows()}
	{:else}
		{@render toolbar()}
		{@render holdingTiles()}
		{@render list()}
	{/if}

	<div class="screen__action">
		<Button href={resolve('/(app)/caja/entregas/registrar')}>Registrar entrega</Button>
	</div>
</Screen>

<PrototypeSwitcher variants={VARIANTS} />

{#snippet holding()}
	<h2 class="section-title">Por entregar ahora</h2>
	{@render holdingRows()}
{/snippet}

{#snippet holdingRows()}
	{#if 0 === data.holding.length}
		<p class="meta holding-none">Nadie tiene efectivo ni depósitos por entregar.</p>
	{:else}
		<ul class="detail-list holding">
			{#each data.holding as person (person.employeeId)}
				<li>
					<a
						class="holding__row"
						href={resolve('/(app)/caja/entregas/[persona]', {
							persona: String(person.employeeId)
						})}
					>
						<b>{person.name}</b>
						<span class="holding__figures">
							<span>Efectivo {formatBalance(person.pending)}</span>
							<span class="meta">Depósitos {formatPesos(person.depositsHeld)}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#snippet holdingTiles()}
	{#if 0 === data.holding.length}
		<p class="meta tiles-none">Nadie tiene efectivo ni depósitos por entregar.</p>
	{:else}
		<p class="meta tiles-title">Por entregar ahora · {formatPesos(holdingTotal)}</p>
		<ul class="tiles">
			{#each data.holding as person (person.employeeId)}
				<li>
					<a
						class="tile"
						href={resolve('/(app)/caja/entregas/[persona]', {
							persona: String(person.employeeId)
						})}
					>
						<b>{person.name}</b>
						<span>Efectivo {formatBalance(person.pending)}</span>
						<span class="meta">Depósitos {formatPesos(person.depositsHeld)}</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#snippet toolbar()}
	<div class="toolbar phone-only">
		<SearchButton appliedCount={applied.length} onclick={() => (isSheetOpen = true)} />
		<span class="meta">{countLabel}</span>
	</div>

	<div class="desktop-only">
		<div class="toolbar">
			<p class="meta">{countLabel}</p>
			<SearchButton
				appliedCount={applied.length}
				isExpanded={areFiltersShown}
				onclick={() => (areFiltersShown = !areFiltersShown)}
			/>
		</div>
		{#if areFiltersShown}
			<!-- No apply button: a changed field reloads the list from its first page. -->
			<form
				class="filters-form"
				method="GET"
				data-sveltekit-keepfocus
				data-sveltekit-noscroll
				onchange={submitOnChange}
			>
				{@render fields('desktop-')}
			</form>
		{/if}
	</div>
{/snippet}

{#snippet list()}
	{#if 0 === data.handovers.length}
		<div class="none">
			<p>Ninguna entrega en estas fechas.</p>
			{#if 0 < applied.length}
				<Button variant="secondary" inline href="{resolve('/(app)/caja/entregas')}?limpiar"
					>Ver esta semana</Button
				>
			{/if}
		</div>
	{:else}
		<div class="phone-only">
			{#each data.handovers as handover (handover.id)}
				<Card>
					{#snippet head()}
						<b>{handover.giver} → {receiverName(handover)}</b>
					{/snippet}
					<p class="meta">{formatLongDay(handover.handoverDate)}</p>
					<p class="card__parts">
						<span>Efectivo {formatPesos(handover.amount)}</span>
						<b class="card__amount">{formatPesos(handover.amount + handover.depositsAmount)}</b>
					</p>
					{#if hasDetail(handover)}
						<p class="card__detail">{@render detail(handover)}</p>
					{/if}
				</Card>
			{/each}
			<Card>
				{#snippet head()}
					<b>Total</b>
					<b class="card__amount">{formatPesos(data.totals.total)}</b>
				{/snippet}
				<p class="meta">
					Efectivo {formatPesos(data.totals.amount)} · Depósitos {formatPesos(
						data.totals.depositsAmount
					)}
				</p>
			</Card>
		</div>

		<table class="table desktop-only">
			<thead>
				<tr>
					<th>Fecha</th>
					<th>Entregó</th>
					<th>Recibió</th>
					<th class="num">Efectivo</th>
					<th class="num">Depósitos</th>
					<th class="num">Total</th>
				</tr>
			</thead>
			<tbody>
				{#each data.handovers as handover (handover.id)}
					<tr class={[hasDetail(handover) && 'has-detail']}>
						<td class="nowrap">{formatLongDay(handover.handoverDate)}</td>
						<td>{handover.giver}</td>
						<td>{receiverName(handover)}</td>
						<td class="num nowrap">{formatPesos(handover.amount)}</td>
						<td class="num nowrap">{formatPesos(handover.depositsAmount)}</td>
						<td class="num nowrap">
							<b>{formatPesos(handover.amount + handover.depositsAmount)}</b>
						</td>
					</tr>
					{#if hasDetail(handover)}
						<tr class="detail-row">
							<td colspan="6"><span class="detail">{@render detail(handover)}</span></td>
						</tr>
					{/if}
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<th colspan="3">Total</th>
					<td class="num nowrap"><b>{formatPesos(data.totals.amount)}</b></td>
					<td class="num nowrap"><b>{formatPesos(data.totals.depositsAmount)}</b></td>
					<td class="num nowrap"><b>{formatPesos(data.totals.total)}</b></td>
				</tr>
			</tfoot>
		</table>

		<div class="pages">
			<Pagination current={filters.page} count={data.pageCount} href={pageHref} />
		</div>
	{/if}
{/snippet}

<BottomSheet bind:open={isSheetOpen} title="Buscar">
	<form method="GET" data-sveltekit-noscroll onsubmit={() => (isSheetOpen = false)}>
		{@render fields('phone-')}
		<div class="sheet__actions">
			<Button
				variant="secondary"
				href="{resolve('/(app)/caja/entregas')}?limpiar"
				onclick={() => (isSheetOpen = false)}
			>
				Limpiar
			</Button>
			<Button type="submit">Ver entregas</Button>
		</div>
	</form>
</BottomSheet>

<style>
	p {
		margin: 0;
	}

	.desktop-only {
		display: none;
	}

	.holding,
	.holding-none {
		margin-bottom: var(--space-9);
	}

	.holding__row {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		padding: var(--space-4) 0;
		color: inherit;
		text-decoration: none;
	}

	.holding__figures {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-variant-numeric: tabular-nums;
	}

	/* PROTOTYPE (#796) variants */
	.holding-after {
		margin-top: var(--space-9);
	}

	.tiles-title,
	.tiles-none {
		margin-bottom: var(--space-3);
	}

	.tiles-none {
		margin-bottom: var(--space-9);
	}

	.tiles {
		display: flex;
		gap: var(--space-4);
		padding: 0 0 var(--space-3);
		margin: 0 0 var(--space-8);
		overflow-x: auto;
		list-style: none;
		scroll-snap-type: x mandatory;
	}

	.tile {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 150px;
		padding: var(--space-4) var(--space-5);
		font-variant-numeric: tabular-nums;
		color: inherit;
		white-space: nowrap;
		text-decoration: none;
		scroll-snap-align: start;
		border: var(--border-w-hair) solid var(--border-default);
		border-radius: var(--radius-md);
	}

	.toolbar {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--space-4);
	}

	.card__parts {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}

	.card__amount {
		font: var(--weight-bold) var(--text-lg) / 1.3 var(--font-sans);
		font-variant-numeric: tabular-nums;
	}

	.card__detail,
	.detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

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

	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
	}

	.sheet__actions {
		display: flex;
		gap: var(--control-gap);
		margin-top: var(--space-9);
	}

	.sheet__actions > :global(:first-child) {
		flex: 1;
	}

	.sheet__actions > :global(:last-child) {
		flex: 2;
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

	.table tfoot th,
	.table tfoot td {
		border-top: var(--border-w-strong) solid var(--border-strong);
		border-bottom: none;
	}

	/* The row and its detail read as one: no rule between them. */
	.table .has-detail td {
		padding-bottom: var(--space-1);
		border-bottom: none;
	}

	.table .detail-row td {
		padding-top: 0;
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.nowrap {
		white-space: nowrap;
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

		.toolbar {
			margin-bottom: var(--space-7);
		}

		.filters-form {
			margin-bottom: var(--space-9);
		}

		.filters {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
			gap: var(--space-7);
			align-items: end;
		}
	}
</style>
