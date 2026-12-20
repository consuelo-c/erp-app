<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge, { INVENTORY_COUNT_STATUS_TONES } from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatCivilDate, getInstantDate } from '#lib/datetime.ts';
	import { INVENTORY_COUNT_STATUS_LABELS } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.counts.filters);

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}
</script>

<svelte:head>
	<title>Conteos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Conteos">
			{#snippet actions()}
				<ListAction label="Nuevo conteo" href={resolve('/(app)/inventario/nuevo')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<ListSearchForm
		dates={{ from: filters.from ?? '', to: filters.to ?? '' }}
		text={{
			label: 'Contado por o producto',
			placeholder: 'Quién contó o nombre del producto',
			value: filters.text
		}}
	>
		{#snippet fields()}
			<Field label="Estado" id="search-estado">
				<Select id="search-estado" name="estado" value={filters.status ?? ''}>
					<option value="">Todos</option>
					{#each Object.entries(INVENTORY_COUNT_STATUS_LABELS) as [status, label] (status)}
						<option value={status}>{label}</option>
					{/each}
				</Select>
			</Field>
		{/snippet}
	</ListSearchForm>

	{#if 0 === data.counts.counts.length}
		<div class="empty">
			<p class="meta">Ningún conteo coincide con la búsqueda.</p>
		</div>
	{:else}
		<table class="table">
			<thead>
				<tr>
					<th>Fecha</th>
					<th>Producto</th>
					<th class="num">Contado</th>
					<th>Contado por</th>
					<th>Estado</th>
				</tr>
			</thead>
			<tbody>
				{#each data.counts.counts as count (count.id)}
					<tr>
						<td class="date nowrap">{formatCivilDate(getInstantDate(count.createdAt))}</td>
						<td class="product">
							{#if data.canReview}
								<a
									class="row-link"
									href={resolve('/(app)/inventario/[id]', { id: String(count.id) })}
								>
									<b>{count.productName}</b>
								</a>
							{:else}
								<b>{count.productName}</b>
							{/if}
						</td>
						<td class="num counted">{count.counted}</td>
						<td class="by">{count.createdBy}</td>
						<td class="status">
							<Badge tone={INVENTORY_COUNT_STATUS_TONES[count.status]}>
								{INVENTORY_COUNT_STATUS_LABELS[count.status]}
							</Badge>
							{#if count.isStale}
								<p class="warning">Desactualizado</p>
							{/if}
							{#if count.overlapIds.length}
								<p class="warning">
									⚠ {1 === count.overlapIds.length
										? 'Hay otro conteo pendiente'
										: `Hay ${count.overlapIds.length} conteos pendientes`} de este producto
								</p>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<div class="pages">
			<Pagination current={filters.page} count={data.counts.pageCount} href={pageHref} />
		</div>
	{/if}
</Screen>

<style>
	p {
		margin: 0;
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

	.nowrap {
		white-space: nowrap;
	}

	.num {
		text-align: right;
	}

	.warning {
		margin-top: var(--space-2);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--warning-fg);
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

	.table th.num {
		text-align: right;
	}

	@media (width <= 600px) {
		.table thead {
			display: none;
		}

		.table,
		.table tbody {
			display: block;
		}

		.table tbody tr {
			display: grid;
			grid-template-areas:
				'product product counted'
				'date by by'
				'status status status';
			grid-template-columns: auto 1fr auto;
			padding: var(--space-4);
			border-bottom: var(--border-w-hair) solid var(--border-default);
		}

		.table td {
			padding: 0;
			border-bottom: 0;
		}

		.product {
			grid-area: product;
			font-weight: var(--weight-semibold);
		}

		.counted {
			grid-area: counted;
		}

		.date {
			grid-area: date;
		}

		.by {
			grid-area: by;
		}

		.by::before {
			margin-inline: var(--space-2);
			content: '·';
		}

		.status {
			grid-area: status;
			margin-top: var(--space-2);
		}
	}

	.table td {
		padding: var(--space-4);
		vertical-align: top;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		margin-top: var(--space-12);
		text-align: center;
	}
</style>
