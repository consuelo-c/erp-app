<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { readVolver, volverSearch } from '#lib/navigation.ts';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import {
		addDays,
		formatLongDay,
		formatPeriod,
		getTodaysDate,
		getWeekStart
	} from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import type { HandoverListRow } from '#lib/server/services/cash-handovers.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const backHref = $derived(readVolver(page.url, ''));
	const weekStart = getWeekStart(getTodaysDate());
	const isThisWeek = $derived(weekStart === filters.from && addDays(weekStart, 6) === filters.to);
	const personName = $derived(
		data.people.find(({ employeeId }) => employeeId === filters.person)?.name
	);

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

	const totalLabel = $derived(`${data.count} ${1 === data.count ? 'entrega' : 'entregas'}`);

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}

	function personHref(employeeId: number): string {
		return `${resolve('/(app)/efectivo/[persona]', { persona: String(employeeId) })}${volverSearch(page.url)}`;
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

{#snippet fields()}
	<Field label="Persona" id="search-persona">
		<Select id="search-persona" name="persona" value={String(filters.person ?? '')}>
			<option value="">Todas</option>
			{#each data.people as person (person.employeeId)}
				<option value={String(person.employeeId)}>{person.name}</option>
			{/each}
		</Select>
	</Field>
{/snippet}

{#snippet detail(handover: HandoverListRow)}
	{#if 0 < handover.orderIds.length}
		<span class="meta">
			Depósitos {formatPesos(handover.depositsAmount)} ·
			{#each handover.orderIds as orderId, index (orderId)}{#if 0 < index},
				{/if}<a
					href="{resolve('/(app)/pedidos/[id]', { id: String(orderId) })}{volverSearch(page.url)}"
				>
					#{orderId}
				</a>{/each}
		</span>
	{/if}
	{#if null !== handover.note}
		<span class="meta">«{handover.note}»</span>
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Entregas de efectivo" backHref={backHref || undefined} />
	{/snippet}

	<ListSearchForm dates={{ from: filters.from, to: filters.to, isRequired: true }} {fields} />
	<ListCount isRestored={data.hasRestoredFilters}>{countLabel}</ListCount>

	{#if 0 === data.handovers.length}
		<div class="none">
			<p>Ninguna entrega en estas fechas.</p>
			{#if 0 < applied.length}
				<Button variant="secondary" inline href="{resolve('/(app)/entregas-de-efectivo')}?limpiar">
					Ver esta semana
				</Button>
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
					<b>Total del periodo ({totalLabel})</b>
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
					<th>Entregó → Recibió</th>
					<th class="num">Efectivo</th>
					<th class="num">Depósitos</th>
					<th class="num">Total</th>
				</tr>
			</thead>
			<tbody>
				{#each data.handovers as handover (handover.id)}
					<tr class={[hasDetail(handover) && 'has-detail']}>
						<td class="nowrap">{formatLongDay(handover.handoverDate)}</td>
						<td>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
							<a class="person-link" href={personHref(handover.giverId)}>{handover.giver}</a>
							→
							{#if null === handover.receiverId}
								{receiverName(handover)}
							{:else}
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
								<a class="person-link" href={personHref(handover.receiverId)}>
									{handover.receiver}
								</a>
							{/if}
						</td>
						<td class="num nowrap">{formatPesos(handover.amount)}</td>
						<td class="num nowrap">{formatPesos(handover.depositsAmount)}</td>
						<td class="num nowrap">
							<b>{formatPesos(handover.amount + handover.depositsAmount)}</b>
						</td>
					</tr>
					{#if hasDetail(handover)}
						<tr class="detail-row">
							<td colspan="5"><span class="detail">{@render detail(handover)}</span></td>
						</tr>
					{/if}
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<th colspan="2">Total del periodo ({totalLabel})</th>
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
</Screen>

<style>
	p {
		margin: 0;
	}

	.desktop-only {
		display: none;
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

	.person-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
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
	}
</style>
