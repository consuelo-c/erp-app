<script module lang="ts">
	/**
	 * The rows the observaciones take at the foot of a printout's column: the label, then each
	 * paragraph at about 60 characters a printed line, its small type erring on the safe side. None
	 * without observaciones.
	 */
	export function observationsRows(observations: string | null): number {
		if (!observations) {
			return 0;
		}
		const lines = observations
			.split('\n')
			.reduce((sum, paragraph) => sum + Math.max(1, Math.ceil(paragraph.length / 60)), 0);
		return 1 + lines;
	}
</script>

<script lang="ts">
	// «Observaciones para el cliente» on the order's and the quote's printouts: what the client reads.
	let { observations }: { observations: string | null } = $props();
</script>

{#if observations}
	<div>
		<div class="print-small observations__label">Observaciones para el cliente</div>
		<p class="print-small observations__text">{observations}</p>
	</div>
{/if}

<style>
	.observations__label {
		font-weight: var(--weight-bold);
	}

	.observations__text {
		margin: 2px 0 0;
		white-space: pre-line;
	}
</style>
