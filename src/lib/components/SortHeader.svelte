<script lang="ts">
	import { page } from '$app/state';
	import { getAriaSort, getSortHref, type ActiveSort } from '#lib/list-sort.ts';
	import Icon from './Icon.svelte';

	interface Props {
		label: string;
		column: string;
		active: ActiveSort;
		isNumeric?: boolean;
	}

	let { label, column, active, isNumeric = false }: Props = $props();

	const ariaSort = $derived(getAriaSort(column, active));
	const href = $derived(getSortHref(page.url.searchParams, column, active));
	const linkClass = $derived(['sort-header__link', ariaSort && 'sort-header__link--active']);
	const icon = $derived.by(() => {
		if (undefined === ariaSort) {
			return 'chevrons-up-down';
		}
		return 'ascending' === ariaSort ? 'arrow-up' : 'arrow-down';
	});
</script>

<th class={['sort-header', isNumeric && 'sort-header--numeric']} aria-sort={ariaSort}>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a query-only href keeps the current route -->
	<a class={linkClass} {href}>{label}<Icon name={icon} /></a>
</th>

<style>
	.sort-header.sort-header--numeric {
		text-align: right;
	}

	.sort-header__link {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		color: inherit;
		text-decoration: none;

		--icon-size: 14px;
	}

	.sort-header__link :global(.icon) {
		opacity: 0.45;
	}

	.sort-header__link--active {
		color: var(--text-body);
	}

	.sort-header__link--active :global(.icon) {
		opacity: 1;
	}

	@media (hover: hover) {
		.sort-header__link:hover {
			color: var(--text-body);
			text-decoration: underline;
		}
	}

	.sort-header__link:focus-visible {
		outline: var(--border-w-strong) solid var(--border-strong);
		outline-offset: var(--space-1);
	}
</style>
