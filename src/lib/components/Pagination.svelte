<script lang="ts">
	import { page } from '$app/state';
	import { getPageNumbers } from '#lib/navigation.ts';

	interface Props {
		current: number;
		count: number;
	}

	let { current, count }: Props = $props();

	function href(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}

	const pageNumbers = $derived(getPageNumbers(current, count));
</script>

{#snippet step(label: string, target: number, isAvailable: boolean)}
	{#if isAvailable}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the href keeps the current route -->
		<a class="pagination__step" href={href(target)}>{label}</a>
	{:else}
		<span class="pagination__step pagination__step--disabled" aria-disabled="true">{label}</span>
	{/if}
{/snippet}

{#if 1 < count}
	<nav class="pagination" aria-label="Páginas">
		{@render step('‹ Anterior', current - 1, 1 < current)}
		{#each pageNumbers as pageNumber, index (pageNumber ?? `gap-${index}`)}
			{#if null === pageNumber}
				<span class="pagination__gap" aria-hidden="true">…</span>
			{:else if pageNumber === current}
				<span class="pagination__item pagination__item--current" aria-current="page">
					{pageNumber}
				</span>
			{:else}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the href keeps the current route -->
				<a class="pagination__item" href={href(pageNumber)} aria-label="Página {pageNumber}">
					{pageNumber}
				</a>
			{/if}
		{/each}
		{@render step('Siguiente ›', current + 1, current < count)}
	</nav>
{/if}

<style>
	.pagination {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
		justify-content: center;
		margin-top: var(--space-8);
	}

	.pagination__item,
	.pagination__step,
	.pagination__gap {
		box-sizing: border-box;
		display: inline-grid;
		place-items: center;
		min-width: 44px;
		height: 44px;
		font: 500 var(--text-base) / 1.2 var(--font-sans);
		font-variant-numeric: tabular-nums;
		color: var(--text-body);
		text-decoration: none;
	}

	.pagination__item,
	.pagination__step {
		padding: 0 var(--space-5);
		background: var(--control-bg);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	a.pagination__item:hover,
	a.pagination__step:hover {
		background: var(--control-hover-bg);
		border-color: var(--text-body);
	}

	a.pagination__item:active,
	a.pagination__step:active {
		background: var(--control-pressed-bg);
	}

	a.pagination__item:focus-visible,
	a.pagination__step:focus-visible {
		outline: none;
		box-shadow: var(--focus-ring);
	}

	.pagination__item--current {
		font-weight: var(--weight-semibold);
		color: var(--selected-fg);
		background: var(--selected-bg);
		border-color: var(--selected-border);
		box-shadow: inset 0 0 0 var(--border-w-hair) var(--selected-border);
	}

	.pagination__step--disabled {
		color: var(--disabled-fg);
		text-decoration: line-through;
		background: var(--disabled-bg);
		border-color: var(--disabled-border);
		border-style: dashed;
	}

	.pagination__gap {
		min-width: auto;
		color: var(--text-secondary);
	}
</style>
