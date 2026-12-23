<script lang="ts">
	// PROTOTYPE for #1204, throwaway: the pending warning and the rejected tag under a product's name.
	import { formatInteger } from '#lib/format.ts';
	import type { Count } from './state.svelte';

	let { pending, isRejected }: { pending: Count | undefined; isRejected: boolean } = $props();
</script>

{#if pending}
	<span class="flag flag--pending">
		⚠ Conteo pendiente: {formatInteger(pending.quantity)} por {pending.by}
	</span>
{:else if isRejected}
	<span class="flag flag--rejected">✕ Conteo rechazado</span>
{/if}

<style>
	.flag {
		display: block;
		margin-top: var(--space-1);
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		white-space: normal;
	}

	.flag--pending {
		color: var(--warning-fg);
	}

	.flag--rejected {
		color: var(--error-fg);
	}
</style>
