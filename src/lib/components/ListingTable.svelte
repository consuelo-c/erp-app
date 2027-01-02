<script lang="ts" module>
	export type ListingColumn = {
		key: string;
		label: string;
		sort?: string;
		main?: boolean;
		badges?: boolean;
		end?: boolean;
		info?: boolean;
	};
</script>

<script lang="ts" generics="Row">
	import type { Snippet } from 'svelte';
	import type { ActiveSort } from '#lib/list-sort.ts';
	import Icon from './Icon.svelte';
	import SortHeader from './SortHeader.svelte';

	interface Props {
		columns: ListingColumn[];
		rows: Row[];
		rowKey: (row: Row) => string | number;
		active: ActiveSort;
		href?: (row: Row) => string | undefined;
		cell: Snippet<[Row, ListingColumn]>;
		badges?: Snippet<[Row]>;
		actions?: Snippet<[Row]>;
		actionsLabel?: string;
		panel?: Snippet<[Row]>;
		footer?: Snippet;
		onopen?: (row: Row) => void;
		canOpen?: (row: Row) => boolean;
		rowClass?: (row: Row) => string | false;
	}

	let {
		columns,
		rows,
		rowKey,
		active,
		href,
		cell,
		badges,
		actions,
		actionsLabel = 'Acciones',
		panel,
		footer,
		onopen,
		canOpen = () => true,
		rowClass
	}: Props = $props();

	let openKey = $state<string | number | null>(null);
	const width = $derived(columns.length + (actions ? 1 : 0));
</script>

<table class="listing-table">
	<thead>
		<tr>
			{#each columns as column (column.key)}
				{#if column.sort}
					<SortHeader label={column.label} column={column.sort} {active} />
				{:else}
					<th class={[(column.end || column.info) && 'end', column.badges && 'col-badges']}>
						{column.label}
					</th>
				{/if}
			{/each}
			{#if actions}<th class="end">{actionsLabel}</th>{/if}
		</tr>
	</thead>
	<tbody>
		{#each rows as row (rowKey(row))}
			{@const key = rowKey(row)}
			{@const link = href?.(row)}
			<tr class={[rowClass?.(row)]}>
				{#each columns as column (column.key)}
					<td
						class={[
							column.main && 'main',
							column.badges && 'col-badges',
							(column.end || column.info) && 'end'
						]}
					>
						{#if column.info}
							<button
								type="button"
								class="info"
								aria-expanded={openKey === key}
								aria-label="Más información"
								onclick={() => (openKey = openKey === key ? null : key)}
							>
								<Icon name="info" />
							</button>
						{:else if column.badges}
							<span class="badges">{@render badges?.(row)}</span>
						{:else if column.main && link}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the page resolves it -->
							<a class="row-link" href={link}>{@render cell(row, column)}</a>
						{:else if column.main && onopen && canOpen(row)}
							<button type="button" class="row-link" onclick={() => onopen(row)}>
								{@render cell(row, column)}
							</button>
						{:else if column.main && panel}
							<button
								type="button"
								class="row-link"
								aria-expanded={openKey === key}
								onclick={() => (openKey = openKey === key ? null : key)}
							>
								{@render cell(row, column)}
							</button>
						{:else}
							{@render cell(row, column)}
						{/if}
					</td>
				{/each}
				{#if actions}
					<td class="end"><span class="actions">{@render actions(row)}</span></td>
				{/if}
			</tr>
			{#if panel && openKey === key}
				<tr class="panel-row">
					<td colspan={width}>{@render panel(row)}</td>
				</tr>
			{/if}
		{/each}
	</tbody>
	{#if footer}
		<tfoot>{@render footer()}</tfoot>
	{/if}
</table>

<style>
	.listing-table {
		display: none;
		width: 100%;
		font-size: var(--text-row);
		border-collapse: collapse;
	}

	.listing-table :global(th) {
		position: sticky;
		top: 0;
		z-index: 2;
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		white-space: nowrap;
		background: var(--surface-subtle);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	td {
		padding: var(--space-4);
		vertical-align: middle;
		white-space: nowrap;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	td.main {
		overflow-wrap: anywhere;
		white-space: normal;
	}

	tfoot :global(th),
	tfoot :global(td) {
		padding: var(--space-4);
		font-weight: var(--weight-bold);
		white-space: nowrap;
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	tfoot :global(th) {
		position: static;
		background: none;
		border-bottom: 0;
	}

	tfoot :global(.end) {
		text-align: right;
	}

	tbody tr {
		position: relative;
	}

	tbody tr:nth-child(even) {
		background: var(--surface-row-alt);
	}

	tbody tr:hover {
		background: var(--surface-highlight);
	}

	.panel-row,
	.panel-row:hover {
		background: var(--surface-card);
	}

	.panel-row td {
		white-space: normal;
	}

	.col-badges {
		width: 1%;
		min-width: 140px;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.end,
	.listing-table :global(th.end) {
		text-align: right;
	}

	.actions {
		display: inline-flex;
		gap: var(--space-3);
		justify-content: flex-end;
	}

	.info {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-round);
	}

	.info[aria-expanded='true'] {
		color: var(--text-body);
		border-color: var(--border-strong);
	}

	.row-link {
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	td :global(a:not(.row-link)),
	td :global(button:not(.row-link)) {
		position: relative;
		z-index: 1;
	}

	@container (width >= 1024px) {
		.listing-table {
			display: table;
		}
	}
</style>
