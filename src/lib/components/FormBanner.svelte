<script lang="ts">
	import Notice from './Notice.svelte';

	let { message }: { message?: string } = $props();
</script>

{#if message}
	<div class="form-banner" data-form-banner>
		<Notice tone="error">{message}</Notice>
	</div>
{/if}
