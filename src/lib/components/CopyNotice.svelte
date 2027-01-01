<script lang="ts">
	let { notice }: { notice: string | null } = $props();
</script>

{#if notice}
	<p class="copy-notice" role="status">{notice}</p>
{/if}

<style>
	.copy-notice {
		position: sticky;
		bottom: 0;
		padding: var(--space-6) var(--space-7);
		margin-top: var(--space-8);
		font: var(--weight-semibold) var(--text-base) / 1.3 var(--font-sans);
		color: var(--surface-card);
		text-align: center;
		background: var(--text-body);
		border-radius: var(--radius-input);
		box-shadow: var(--shadow-dialog);
	}
</style>
