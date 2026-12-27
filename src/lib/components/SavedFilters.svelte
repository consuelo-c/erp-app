<script lang="ts">
	// PROTOTYPE (#1318): no sand background in variant D
	import { searchFormPrototype } from '#lib/prototype-search-form.svelte.ts';
</script>

<span class={['saved', 'D' === searchFormPrototype.variant && 'saved--plain']}>
	Filtros guardados ·
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a query-only href keeps the current route -->
	<a class="saved__clear" href="?limpiar">Limpiar</a>
</span>

<style>
	.saved {
		display: inline-flex;
		flex: none;
		gap: var(--space-2);
		align-items: center;
		padding: var(--space-1) var(--space-2) var(--space-1) var(--space-5);
		font: var(--weight-semibold) var(--text-sm) / 1.2 var(--font-sans);
		color: var(--selected-fg);
		background: var(--selected-bg);
		border: 1px solid var(--selected-border);
		border-radius: var(--radius-pill);
	}

	.saved--plain {
		padding-left: 0;
		background: none;
		border-color: transparent;
	}

	.saved__clear {
		position: relative;
		display: inline-flex;
		align-items: center;
		min-height: var(--space-14);
		padding: 0 var(--space-4);
		color: var(--brand-ink);
		text-decoration: underline;
	}

	.saved__clear::after {
		position: absolute;
		inset: calc((var(--tap-min) - 100%) / -2) 0;
		content: '';
	}
</style>
