<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';

	let { message }: { message: string } = $props();
</script>

<div class="season-notice">
	<Notice tone="warning">⚠ {message} Puedes continuar igual.</Notice>
</div>

<style>
	.season-notice {
		margin-top: var(--space-3);
	}
</style>
