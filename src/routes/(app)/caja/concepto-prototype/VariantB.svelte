<script lang="ts">
	// PROTOTYPE (#886) B: every concept a chip, any number ticked; none ticked is every concept.
	// A P&L link lands with its concepts ticked. «Quitar» unticks them all.
	import Chip from '$lib/components/Chip.svelte';
	import { CASH_CONCEPT_LABELS } from '$lib/labels';
	import type { CashConcept } from '$lib/server/services/cash';
	import { options } from './shared';

	let { concepts, seesPayroll }: { concepts: CashConcept[]; seesPayroll: boolean } = $props();

	// svelte-ignore state_referenced_locally
	let ticked = $state(
		Object.fromEntries(options(seesPayroll).map((concept) => [concept, concepts.includes(concept)]))
	);
	const count = $derived(Object.values(ticked).filter(Boolean).length);
</script>

<fieldset class="concepts">
	<legend class="field__label">
		Concepto · {0 === count ? 'todos' : `${count} de ${options(seesPayroll).length}`}
		{#if 0 < count}
			<button
				type="button"
				class="clear"
				onclick={() => Object.keys(ticked).forEach((concept) => (ticked[concept] = false))}
				>Quitar</button
			>
		{/if}
	</legend>
	<div class="wrap">
		{#each options(seesPayroll) as concept (concept)}
			<Chip
				name="concepto"
				value={concept}
				label={CASH_CONCEPT_LABELS[concept]}
				bind:checked={ticked[concept]}
			/>
		{/each}
	</div>
</fieldset>

<style>
	.concepts {
		padding: 0;
		margin: 0;
		border: 0;
	}

	.wrap {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}

	.clear {
		margin-left: var(--space-4);
		color: var(--text-link, inherit);
		text-decoration: underline;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>
