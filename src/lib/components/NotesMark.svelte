<script lang="ts">
	import Icon from './Icon.svelte';
</script>

<span class="notes-mark" role="img" aria-label="Tiene notas" title="Tiene notas">
	<Icon name="sticky-note" />
</span>

<style>
	.notes-mark {
		display: inline-flex;
		align-items: center;
		vertical-align: middle;
		color: var(--text-secondary);
	}
</style>
