<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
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
			<div class="phone-only">
				{#each data.receivables as receivable (receivable.id)}
					<Card href={resolve('/(app)/cuentas-de-cobro/[id]', { id: String(receivable.id) })}>
						{#snippet head()}
							<b>Nº {receivable.id}</b>
							{#if receivable.isInAccounting}
								<Badge tone="info">En contabilidad</Badge>
							{/if}
						{/snippet}
						<p class="meta">{receivable.clientName} · {formatLongDay(receivable.serviceDate)}</p>
						<div class="card__amounts">
							<span class="card__amount">{formatPesos(receivable.total)}</span>
							{#if receivable.isVoid}
								<span class="meta">Anulada</span>
							{:else if receivable.balance < 0}
								<span class="meta credit">Saldo a favor {formatPesos(-receivable.balance)}</span>
							{:else if 0 === receivable.balance}
								<span class="meta">Pagado</span>
							{:else}
								<span class="meta">Saldo {formatPesos(receivable.balance)}</span>
							{/if}
						</div>
					</Card>
				{/each}
			</div>

			<table class="table desktop-only">
				<thead>
					<tr>
						<SortHeader label="Nº" column="id" active={sort} isNumeric />
						<th>Cliente</th>
						<SortHeader label="Fecha del servicio" column="date" active={sort} />
						<th class="num">Total</th>
						<th class="num">Saldo</th>
						<th aria-label="Contabilidad"></th>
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
							{#if receivable.isVoid}
								<td class="num nowrap secondary">Anulada</td>
							{:else if receivable.balance < 0}
								<td class="num nowrap credit">A favor {formatPesos(-receivable.balance)}</td>
							{:else if 0 === receivable.balance}
								<td class="num nowrap secondary">Pagado</td>
							{:else}
								<td class="num nowrap"><b>{formatPesos(receivable.balance)}</b></td>
							{/if}
							<td>
								{#if receivable.isInAccounting}
									<Badge tone="info">En contabilidad</Badge>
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
</Screen>

<style>
	p {
		margin: 0;
	}

	.desktop-only {
		display: none;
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

	.secondary {
		color: var(--text-secondary);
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
