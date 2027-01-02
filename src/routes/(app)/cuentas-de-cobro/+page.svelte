<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import { formatLongDay, formatPeriod } from '#lib/datetime.ts';
	import { formatListCount, formatPesos } from '#lib/format.ts';
	import { getActiveSort, getSortParameters } from '#lib/list-sort.ts';
	import type { ReceivableSummary } from '#lib/server/services/receivables.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const sort = $derived(getActiveSort(filters, 'id'));

	const period = $derived(describePeriod(filters.from, filters.to));
	const applied = $derived(
		[
			period,
			filters.text && `Búsqueda: ${filters.text}`,
			filters.hasBalance && 'Con saldo pendiente'
		].filter((piece) => 'string' === typeof piece)
	);
	const isFiltered = $derived(0 < applied.length);
	const COLUMNS: ListingColumn[] = [
		{ key: 'id', label: 'Nº', sort: 'id' },
		{ key: 'client', label: 'Cliente', main: true },
		{ key: 'date', label: 'Fecha del servicio', sort: 'date' },
		{ key: 'total', label: 'Total', end: true },
		{ key: 'balance', label: 'Saldo', end: true },
		{ key: 'status', label: 'Estado', badges: true }
	];

	const openHref = (receivable: ReceivableSummary) =>
		resolve('/(app)/cuentas-de-cobro/[id]', { id: String(receivable.id) });

	const countLabel = $derived(
		formatListCount(data.total, ['cuenta de cobro', 'cuentas de cobro'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);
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
</script>

<svelte:head>
	<title>Cuentas de cobro · Banquetes Consuelo C</title>
</svelte:head>

{#snippet status(receivable: ReceivableSummary)}
	{@const state = statusOf(receivable)}
	<span class="badges">
		<Badge tone={state.tone}>{state.label}</Badge>
		{#if receivable.isInAccounting}
			<span class="lock" role="img" aria-label="En contabilidad" title="En contabilidad">
				<Icon name="lock" />
			</span>
		{/if}
	</span>
{/snippet}

{#snippet balance(receivable: ReceivableSummary, isLabelled: boolean)}
	{#if receivable.isVoid}
		<span class="meta">—</span>
	{:else if receivable.balance < 0}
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
			fieldNames={['pendiente']}
			clearHref="{resolve('/(app)/cuentas-de-cobro')}?limpiar"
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

		{#if 0 === data.receivables.length}
			<div class="none">
				<p>Ninguna cuenta de cobro coincide con estos filtros.</p>
			</div>
		{:else}
			{#each data.receivables as receivable (receivable.id)}
				<ListingCard href={openHref(receivable)}>
					{#snippet badges()}{@render status(receivable)}{/snippet}
					{receivable.clientName}
					{#snippet secondary()}
						<div>Nº {receivable.id} · {formatLongDay(receivable.serviceDate)}</div>
						<div>Total {formatPesos(receivable.total)}</div>
					{/snippet}
					{#snippet amount()}{@render balance(receivable, true)}{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.receivables}
				rowKey={(receivable) => receivable.id}
				active={sort}
				href={openHref}
			>
				{#snippet cell(receivable, column)}
					{#if 'id' === column.key}
						<b class="figure">{receivable.id}</b>
					{:else if 'client' === column.key}
						{receivable.clientName}
					{:else if 'date' === column.key}
						{formatLongDay(receivable.serviceDate)}
					{:else if 'total' === column.key}
						<b class="figure">{formatPesos(receivable.total)}</b>
					{:else}
						{@render balance(receivable, false)}
					{/if}
				{/snippet}
				{#snippet badges(receivable)}{@render status(receivable)}{/snippet}
			</ListingTable>
			<ListCount>{[countLabel, ...applied].join(' · ')}</ListCount>
			<Pagination current={filters.page} count={data.pageCount} />
		{/if}
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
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

	.credit {
		color: var(--message-success-fg);
	}
</style>
