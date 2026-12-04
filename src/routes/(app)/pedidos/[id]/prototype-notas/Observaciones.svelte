<script lang="ts">
	// PROTOTYPE (#831): the client-facing text, kept visibly apart from the internal notas.
	import Icon from '$lib/components/Icon.svelte';
	import { OBSERVACIONES } from './stub';
</script>

<h2 class="section-title">Observaciones para el cliente</h2>
<div class="obs">
	<p>{OBSERVACIONES}</p>
	<p class="meta"><Icon name="info" /> Las ve el cliente en su enlace y en la impresión</p>
</div>

<style>
	.obs {
		padding: var(--space-6) var(--space-7);
		margin-bottom: var(--space-9);
		background: var(--surface-card);
		border: var(--border-w) dashed var(--border-strong);
		border-radius: var(--radius-input);
	}

	p {
		margin: 0;
		line-height: 1.4;
	}

	.meta {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		margin-top: var(--space-4);
	}
</style>
