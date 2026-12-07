<script lang="ts">
	// PROTOTYPE (#886) A: one Concepto select, one concept or «Todos». A P&L link with several
	// concepts adds an extra option naming them, selected; «Todos» + Buscar clears.
	import Field from '$lib/components/Field.svelte';
	import Select from '$lib/components/Select.svelte';
	import { CASH_CONCEPT_LABELS } from '$lib/labels';
	import type { CashConcept } from '$lib/server/services/cash';
	import { options } from './shared';

	let { concepts, seesPayroll }: { concepts: CashConcept[]; seesPayroll: boolean } = $props();

	const several = $derived(1 < concepts.length);
	const value = $derived(several ? concepts.join(',') : (concepts[0] ?? ''));
</script>

<Field label="Concepto" id="search-concepto">
	<Select id="search-concepto" name="concepto" {value}>
		<option value="">Todos</option>
		{#if several}
			<option value={concepts.join(',')}>
				{concepts.map((concept) => CASH_CONCEPT_LABELS[concept]).join(' + ')}
			</option>
		{/if}
		{#each options(seesPayroll) as concept (concept)}
			<option value={concept}>{CASH_CONCEPT_LABELS[concept]}</option>
		{/each}
	</Select>
</Field>
