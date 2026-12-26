<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		showLabel?: boolean;
	}

	let { showLabel = false }: Props = $props();
</script>

<span class="notes-mark" role="img" aria-label="Tiene notas" title="Tiene notas">
	<Icon name="sticky-note" />
	{#if showLabel}<span class="notes-mark__text" aria-hidden="true">Notas</span>{/if}
</span>

<style>
	.notes-mark {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		vertical-align: middle;
		color: var(--text-secondary);
	}

	.notes-mark__text {
		display: none;
		font-size: var(--text-sm);
	}

	@media (width >= 1024px) {
		.notes-mark__text {
			display: inline;
		}
	}
</style>
