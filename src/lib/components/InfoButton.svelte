<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		expanded: boolean;
		onclick: () => void;
	}

	let { expanded, onclick }: Props = $props();
</script>

<button type="button" class="info" aria-expanded={expanded} aria-label="Más información" {onclick}>
	<Icon name="info" />
</button>

<style>
	.info {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--info-size, 36px);
		height: var(--info-size, 36px);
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
</style>
