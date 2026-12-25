<script lang="ts">
	import type { Snippet } from 'svelte';
	import SavedFilters from './SavedFilters.svelte';

	interface Props {
		isRestored: boolean;
		children: Snippet;
	}

	let { isRestored, children }: Props = $props();
</script>

<div class="list-count">
	<p class="meta">{@render children()}</p>
	{#if isRestored}<SavedFilters />{/if}
</div>

<style>
	.list-count {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
		margin: var(--list-count-margin, 0 0 var(--space-7));
	}
</style>
