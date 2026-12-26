<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import SortHeader from '#lib/components/SortHeader.svelte';
	import { formatLongDay, formatPeriod } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import { getActiveSort, getSortParameters } from '#lib/list-sort.ts';
	import type { ReceivableSummary } from '#lib/server/services/receivables.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const sort = $derived(getActiveSort(filters));

	const period = $derived(describePeriod(filters.from, filters.to));
	const applied = $derived(
		[
			period,
			filters.text && `Búsqueda: ${filters.text}`,
			filters.hasBalance && 'Con saldo pendiente'
		].filter((piece) => 'string' === typeof piece)
	);
	const isFiltered = $derived(0 < applied.length);
	const countLabel = $derived.by(() => {
		const count = `${data.total} ${1 === data.total ? 'cuenta de cobro' : 'cuentas de cobro'}`;
		return 1 < data.pageCount ? `${count} · página ${filters.page} de ${data.pageCount}` : count;
	});
	const isEmpty = $derived(!isFiltered && 0 === data.receivables.length);

	function statusOf(receivable: ReceivableSummary): {
		label: string;
		tone: 'warning' | 'success' | 'cancelled';
	} {
		if (receivable.isVoid) {
			return { label: 'Anulada', tone: 'cancelled' };
		}
		return 0 < receivable.balance
			? { label: 'Pendiente', tone: 'warning' }
			: { label: 'Pagada', tone: 'success' };
	}

	function describePeriod(from: string | undefined, to: string | undefined): string | undefined {
		if (from && to) {
			return from === to ? formatLongDay(from) : formatPeriod(from, to);
		}
		if (from) {
			return `Desde ${formatLongDay(from)}`;
		}
		return to && `Hasta ${formatLongDay(to)}`;
	}

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}
</script>

<svelte:head>
	<title>Cuentas de cobro · Banquetes Consuelo C</title>
</svelte:head>

{#snippet status(receivable: ReceivableSummary)}
	<Badge tone={statusOf(receivable).tone}>{statusOf(receivable).label}</Badge>
	{#if receivable.isInAccounting}
		<span class="lock" role="img" aria-label="En contabilidad" title="En contabilidad">
			<Icon name="lock" />
		</span>
	{/if}
{/snippet}

{#snippet balance(receivable: ReceivableSummary, isLabelled: boolean)}
	{#if receivable.balance < 0}
		<span class="credit">A favor {formatPesos(-receivable.balance)}</span>
	{:else}
		<b>{isLabelled ? 'Saldo ' : ''}{formatPesos(receivable.balance)}</b>
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cuentas de cobro">
			{#snippet actions()}
				<ListAction label="Nueva cuenta de cobro" href={resolve('/(app)/cuentas-de-cobro/nueva')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if isEmpty}
		<div class="empty">
			<p>Aún no hay cuentas de cobro.</p>
			<p class="meta">Se emiten desde «Nueva cuenta de cobro» o desde el detalle de un pedido.</p>
		</div>
	{:else}
		<ListSearchForm
			dates={{ from: filters.from, to: filters.to }}
			kept={getSortParameters(filters)}
			text={{
				label: 'Nombre, teléfono, usuario (WA) o número',
				placeholder: 'Ej. Postobón, 604 576 o 1250',
				value: filters.text
			}}
		>
			{#snippet fields()}
				<Field label="Saldo" id="search-pendiente">
					<Chip
						id="search-pendiente"
						name="pendiente"
						value="1"
						label="Con saldo pendiente"
						checked={true === filters.hasBalance}
					/>
				</Field>
			{/snippet}
		</ListSearchForm>
		<ListCount isRestored={data.hasRestoredFilters}>
			{[countLabel, ...applied].join(' · ')}
		</ListCount>

		{#if 0 === data.receivables.length}
			<div class="none">
				<p>Ninguna cuenta de cobro coincide con estos filtros.</p>
				<Button variant="secondary" inline href="{resolve('/(app)/cuentas-de-cobro')}?limpiar">
					Ver todas
				</Button>
			</div>
		{:else}
			<ul class="phone-only rows">
				{#each data.receivables as receivable (receivable.id)}
					<li>
						<a
							class="row__link"
							href={resolve('/(app)/cuentas-de-cobro/[id]', { id: String(receivable.id) })}
						>
							<span class="row__main">
								<b>{receivable.clientName}</b>
								<span class="meta">
									Nº {receivable.id} · {formatLongDay(receivable.serviceDate)} · Total {formatPesos(
										receivable.total
									)}
								</span>
								<span class="row__status">
									{@render status(receivable)}
								</span>
							</span>
							<span class="row__amount">{@render balance(receivable, true)}</span>
						</a>
					</li>
				{/each}
			</ul>

			<table class="table desktop-only">
				<thead>
					<tr>
						<SortHeader label="Nº" column="id" active={sort} isNumeric />
						<th>Cliente</th>
						<SortHeader label="Fecha del servicio" column="date" active={sort} />
						<th class="num">Total</th>
						<th class="num">Saldo</th>
						<th>Estado</th>
					</tr>
				</thead>
				<tbody>
					{#each data.receivables as receivable (receivable.id)}
						<tr>
							<td class="num">
								<a
									class="row-link"
									href={resolve('/(app)/cuentas-de-cobro/[id]', { id: String(receivable.id) })}
								>
									<b>{receivable.id}</b>
								</a>
							</td>
							<td>{receivable.clientName}</td>
							<td class="nowrap">{formatLongDay(receivable.serviceDate)}</td>
							<td class="num nowrap"><b>{formatPesos(receivable.total)}</b></td>
							<td class="num nowrap">{@render balance(receivable, false)}</td>
							<td>{@render status(receivable)}</td>
						</tr>
					{/each}
				</tbody>
			</table>

			<div class="pages">
				<Pagination current={filters.page} count={data.pageCount} href={pageHref} />
			</div>
		{/if}
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.desktop-only {
		display: none;
	}

	.rows {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.row__link {
		display: flex;
		gap: var(--space-4);
		align-items: flex-start;
		justify-content: space-between;
		min-height: 44px;
		padding: var(--space-4) 0;
		font-variant-numeric: tabular-nums;
		color: inherit;
		text-decoration: none;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row__main {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}

	.row__status {
		display: flex;
		gap: var(--space-3);
		align-items: center;
	}

	.row__amount {
		white-space: nowrap;
	}

	.lock {
		display: inline-flex;
		color: var(--text-secondary);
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

	.empty {
		gap: var(--space-3);
	}

	.pages {
		margin-top: var(--space-8);
	}

	.table {
		width: 100%;
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table :global(th) {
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

	.credit {
		color: var(--success-fg);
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
	}
</style>
