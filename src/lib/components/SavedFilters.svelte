<span class="saved">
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
		padding: 2px 4px 2px 10px;
		font: var(--weight-semibold) 13px / 1.2 var(--font-sans);
		color: var(--selected-fg);
		background: var(--selected-bg);
		border: 1px solid var(--selected-border);
		border-radius: 999px;
	}

	.saved__clear {
		display: inline-flex;
		align-items: center;
		min-height: 28px;
		padding: 0 8px;
		color: var(--brand-ink);
		text-decoration: underline;
	}
</style>
