<script lang="ts">
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		appliedCount: number;
		isExpanded?: boolean;
		onclick?: () => void;
	}

	let { appliedCount, isExpanded, onclick }: Props = $props();

	const label = $derived(true === isExpanded ? 'Ocultar búsqueda' : 'Buscar');
</script>

<span class={['search-button', 0 < appliedCount && 'search-button--applied']}>
	<Button type="button" variant="secondary" size="sm" inline aria-expanded={isExpanded} {onclick}>
		<Icon name="search" />
		{label}{0 < appliedCount ? ` (${appliedCount})` : ''}
	</Button>
</span>

<style>
	.search-button {
		display: contents;
	}

	.search-button--applied {
		--action-secondary-border: var(--info-fg);
	}

	.search-button--applied :global(.icon) {
		color: var(--info-fg);
	}
</style>
