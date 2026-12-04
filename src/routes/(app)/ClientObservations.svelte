<script lang="ts">
	// «Observaciones para el cliente» on an order's or a quote's screen: in a dashed box, so they're
	// never taken for the team's notas.
	interface Props {
		observations: string | null;
	}

	let { observations }: Props = $props();
</script>

{#if observations}
	<h2 class="section-title">Observaciones para el cliente</h2>
	<div class="observations">
		<p class="observations__text">{observations}</p>
		<p class="observations__hint">Las ve el cliente en su enlace y en la impresión</p>
	</div>
{/if}

<style>
	.observations {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		padding: var(--space-6) var(--space-7);
		border: var(--border-w) dashed var(--border-default);
		border-radius: var(--radius-card);
	}

	.observations__text {
		margin: 0;
		font-size: var(--text-base);
		line-height: 1.4;
		white-space: pre-line;
	}

	.observations__hint {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	.observations + :global(.section-title) {
		margin-top: var(--space-9);
	}
</style>
