<script lang="ts">
	import { resolve } from '$app/paths';
	import BottomSheet from '$lib/components/BottomSheet.svelte';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Input from '$lib/components/Input.svelte';
	import NotesMark from '$lib/components/NotesMark.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import SearchButton from '$lib/components/SearchButton.svelte';
	import { formatInstantTime, formatPeriod, formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos, formatSignedPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import type { CashBookEntry } from '$lib/server/services/cash';
	import type { PageProps } from './$types';

	// An auditable record, not a day's close: no opening balance, and the net mixes cash with
	// transfers. Rows on a phone, a wider table from 1024px; the filters in a sheet on a phone and
	// under a toggle on a desktop, both a GET form, so a filtered book is a URL. A row opens its
	// movement's page.
	let { data }: PageProps = $props();

	const filters = $derived(data.book.filters);
	const entries = $derived(data.book.entries);
	const totals = $derived(data.book.totals);

	const period = $derived(formatPeriod(filters.from, filters.to));
	// The filters beyond the period, counted the way the screen reads them: «2 filtros más». A
	// profit-and-loss line's concepts count as one.
	const extraCount = $derived(
		[filters.text, 0 === filters.concepts.length ? undefined : filters.concepts].filter(
			(value) => undefined !== value
		).length
	);
	const extras = $derived(
		0 === extraCount ? '' : ` · ${extraCount} ${1 === extraCount ? 'filtro más' : 'filtros más'}`
	);
	const net = $derived(formatBalance(totals.net));

	let isSheetOpen = $state(false);
	let areFiltersShown = $state(false);

	// The link: the cuenta de cobro whose payment it's part of, else the order it belongs to, the
	// payroll week it pays, or a standalone movement's party.
	function link(entry: CashBookEntry): string {
		if (null !== entry.receivableId) {
			return `cuenta de cobro Nº ${entry.receivableId}`;
		}
		if (null !== entry.orderId) {
			return `pedido #${entry.orderId}`;
		}
		return null === entry.weekNumber ? (entry.payee ?? '') : `Semana ${entry.weekNumber}`;
	}

	// Who the money went to or came from: the employee paid, or the payee.
	function party(entry: CashBookEntry): string {
		return entry.employeeName ?? entry.payee ?? '';
	}

	function joined(...parts: (string | null)[]): string {
		return parts.filter(Boolean).join(' · ');
	}

	// A phone's second line: what it was and for whom.
	function summary(entry: CashBookEntry): string {
		if (null === entry.weekNumber && null === entry.orderId && null === entry.receivableId) {
			return joined(entry.description, entry.payee);
		}
		return joined(link(entry), party(entry));
	}

	function submitOnChange(event: Event & { currentTarget: HTMLFormElement }) {
		event.currentTarget.requestSubmit();
	}
</script>

<svelte:head>
	<title>Caja · Banquetes Consuelo C</title>
</svelte:head>

{#snippet fields(prefix: string)}
	<div class="filters">
		<div class="field-row">
			<Field label="Desde" id="{prefix}desde">
				<Input id="{prefix}desde" name="desde" type="date" value={filters.from} />
			</Field>
			<Field label="Hasta" id="{prefix}hasta">
				<Input id="{prefix}hasta" name="hasta" type="date" value={filters.to} />
			</Field>
		</div>
		<div class="filters__search">
			<Field label="Nombre o descripción" id="{prefix}texto">
				<span class="search">
					<Icon name="search" />
					<Input
						id="{prefix}texto"
						name="texto"
						type="search"
						placeholder="Ej. Almacén Éxito"
						value={filters.text ?? ''}
					/>
				</span>
			</Field>
		</div>
		<!-- A profit-and-loss line's concepts: kept while the period or the text change. -->
		{#each filters.concepts as concept (concept)}
			<input type="hidden" name="concepto" value={concept} />
		{/each}
	</div>
{/snippet}

{#snippet clearFilters()}
	<Button variant="secondary" size="sm" inline href="{resolve('/(app)/caja')}?limpiar"
		>Limpiar filtros</Button
	>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Caja" />
	{/snippet}

	<div class="desktop-only">
		<div class="book__toolbar">
			<p class="book__period">{period}</p>
			<SearchButton
				appliedCount={extraCount}
				isExpanded={areFiltersShown}
				onclick={() => (areFiltersShown = !areFiltersShown)}
			/>
		</div>
		{#if areFiltersShown}
			<!-- No apply button: a changed field reloads the book. -->
			<form method="GET" data-sveltekit-keepfocus data-sveltekit-noscroll onchange={submitOnChange}>
				{@render fields('desktop-')}
			</form>
		{/if}
		<div class="book__count">
			<p class="meta">
				{entries.length}
				{1 === entries.length ? 'movimiento' : 'movimientos'}{extras}
			</p>
			{#if extraCount}
				{@render clearFilters()}
			{/if}
		</div>
	</div>

	<div class="book__filter phone-only">
		<SearchButton appliedCount={extraCount} onclick={() => (isSheetOpen = true)} />
	</div>

	<p class="meta phone-only">Totales de {period}{extras}</p>

	<!-- The period's net, not a cash balance: it mixes cash with transfers. -->
	<div class="stat-grid">
		<div class="stat stat--income">
			<div class="stat__label">Entradas</div>
			<div class="stat__value">{formatPesos(totals.inflow)}</div>
		</div>
		<div class="stat stat--expense">
			<div class="stat__label">Salidas</div>
			<div class="stat__value">{formatPesos(totals.outflow)}</div>
		</div>
		<div class="stat">
			<div class="stat__label">Neto</div>
			<div class="stat__value">{net}</div>
		</div>
	</div>

	{#if 0 === entries.length}
		<div class="empty">
			<p class="meta">Ningún movimiento coincide con los filtros.</p>
			{@render clearFilters()}
		</div>
	{:else}
		<table class="table phone-only">
			<thead>
				<tr>
					<th>Fecha</th>
					<th>Movimiento</th>
					<th class="num">Valor</th>
				</tr>
			</thead>
			<tbody>
				{#each entries as entry (entry.id)}
					<tr>
						<td class="nowrap">
							{formatShortDay(entry.movementDate)}
							<div class="meta">{formatInstantTime(entry.recordedAt)}</div>
						</td>
						<td>
							<a class="row-link" href={resolve('/(app)/caja/[id]', { id: String(entry.id) })}
								>{CASH_CONCEPT_LABELS[entry.concept]}</a
							>
							{#if entry.hasNotes}<NotesMark />{/if}
							<div class="meta">{summary(entry)}</div>
							<div class="meta">
								{joined(PAYMENT_METHOD_LABELS[entry.method], entry.recordedBy)}
							</div>
						</td>
						<td class="num nowrap">
							<b class={0 < entry.amount ? 'income' : 'expense'}>
								{formatSignedPesos(entry.amount)}
							</b>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<table class="table desktop-only">
			<thead>
				<tr>
					<th>Fecha</th>
					<th>Concepto</th>
					<th class="num">Valor</th>
					<th>Método</th>
					<th>Relacionado</th>
					<th>Registró</th>
				</tr>
			</thead>
			<tbody>
				{#each entries as entry (entry.id)}
					<tr>
						<td class="nowrap">
							{formatShortDay(entry.movementDate)}
							<div class="meta">{formatInstantTime(entry.recordedAt)}</div>
						</td>
						<td>
							<a class="row-link" href={resolve('/(app)/caja/[id]', { id: String(entry.id) })}
								>{CASH_CONCEPT_LABELS[entry.concept]}</a
							>
							{#if entry.hasNotes}<NotesMark />{/if}
							<div class="meta">{entry.description ?? party(entry)}</div>
						</td>
						<td class="num nowrap">
							<b class={0 < entry.amount ? 'income' : 'expense'}>
								{formatSignedPesos(entry.amount)}
							</b>
						</td>
						<td>{PAYMENT_METHOD_LABELS[entry.method]}</td>
						<!-- Above the row's link, so the order or cuenta opens instead of the movement. -->
						<td class="related">
							{#if null !== entry.receivableId}
								<a
									href={resolve('/(app)/cuentas-de-cobro/[id]', {
										id: String(entry.receivableId)
									})}>{link(entry)}</a
								>
							{:else if null !== entry.orderId}
								<a href={resolve('/(app)/pedidos/[id]', { id: String(entry.orderId) })}
									>{link(entry)}</a
								>
							{:else}
								{link(entry)}
							{/if}
						</td>
						<td>{entry.recordedBy}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}

	<div class="screen__action">
		<Button href={resolve('/(app)/caja/registrar')}>Registrar movimiento</Button>
	</div>
</Screen>

<BottomSheet bind:open={isSheetOpen} title="Buscar">
	<form method="GET" data-sveltekit-noscroll onsubmit={() => (isSheetOpen = false)}>
		{@render fields('phone-')}
		<div class="sheet__actions">
			<Button
				variant="secondary"
				href="{resolve('/(app)/caja')}?limpiar"
				onclick={() => (isSheetOpen = false)}
			>
				Limpiar
			</Button>
			<Button type="submit">Ver movimientos</Button>
		</div>
	</form>
</BottomSheet>

<style>
	p {
		margin: 0;
	}

	/* The concept is the row's link, and its hit area covers the whole row. */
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

	.related a {
		position: relative;
		z-index: 1;
	}

	.desktop-only {
		display: none;
	}

	.nowrap {
		white-space: nowrap;
	}

	.phone-only.meta {
		margin-bottom: var(--space-4);
	}

	.book__filter {
		margin-bottom: var(--space-6);
	}

	/* Stat tiles: the period's totals. */
	.stat-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-4);
	}

	.stat {
		min-width: 0;
		padding: var(--space-5);
		text-align: center;
		background: var(--surface-subtle);
		border-radius: var(--radius-input);
	}

	.stat__label {
		font-size: var(--text-xs);
		color: var(--text-secondary);
	}

	.stat__value {
		font-weight: var(--weight-bold);
	}

	.stat--income .stat__value,
	.income {
		color: var(--income);
	}

	.stat--expense .stat__value,
	.expense {
		color: var(--expense);
	}

	.table {
		width: 100%;
		margin-top: var(--space-9);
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
		vertical-align: top;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.empty {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		margin-top: var(--space-12);
		text-align: center;
	}

	/* The filters: the period side by side and the search full width. */
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.search {
		position: relative;
		display: block;
	}

	.search :global(.icon) {
		position: absolute;
		top: 50%;
		left: var(--input-icon-inset);
		color: var(--text-disabled);
		pointer-events: none;
		translate: 0 -50%;
	}

	.search :global(.input) {
		padding-left: var(--input-icon-pad);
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

	@container (width >= 1024px) {
		.phone-only,
		.phone-only.meta {
			display: none;
		}

		.desktop-only {
			display: block;
		}

		.table.desktop-only {
			display: table;
		}

		.book__toolbar {
			display: flex;
			gap: var(--space-8);
			align-items: center;
			justify-content: space-between;
			margin-bottom: var(--space-9);
		}

		.book__period {
			font-size: var(--text-base);
			font-weight: var(--weight-semibold);
			color: var(--text-secondary);
		}

		.filters {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
			gap: var(--space-7);
		}

		/* The pair becomes cells of the grid like the search. */
		.field-row {
			display: contents;
		}

		.filters__search {
			grid-column: span 2;
			max-width: 560px;
		}

		.book__count {
			display: flex;
			gap: var(--space-8);
			align-items: center;
			margin: var(--space-9) 0 var(--space-4);
		}

		.stat-grid {
			max-width: 560px;
		}
	}
</style>
