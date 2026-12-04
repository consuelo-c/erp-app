<script lang="ts">
	import Icon from './Icon.svelte';
</script>

<!-- A list row's «Tiene notas»: its record has at least one nota to read. -->
<span class="notes-mark" role="img" aria-label="Tiene notas" title="Tiene notas">
	<Icon name="sticky-note" />
</span>

<style>
	.notes-mark {
		display: inline-flex;
		vertical-align: middle;
		color: var(--text-secondary);
	}
</style>
