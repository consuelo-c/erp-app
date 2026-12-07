<script lang="ts">
	// PROTOTYPE (#886) C: the select speaks the P&L's language: its lines first, so a P&L link lands
	// on its line by name; the concepts no line sums (deposits) after. «Todos» + Buscar clears.
	import Field from '$lib/components/Field.svelte';
	import Select from '$lib/components/Select.svelte';
	import { CASH_CONCEPT_LABELS } from '$lib/labels';
	import type { CashConcept } from '$lib/server/services/cash';
	import { PNL_LINES, options } from './shared';

	let { concepts, seesPayroll }: { concepts: CashConcept[]; seesPayroll: boolean } = $props();

	const lines = $derived(
		PNL_LINES.filter((line) => seesPayroll || !line.concepts.includes('PAYROLL'))
	);
	const inLines = $derived(new Set(lines.flatMap((line) => line.concepts)));
	const rest = $derived(options(seesPayroll).filter((concept) => !inLines.has(concept)));
	const value = $derived([...concepts].sort().join(','));
	const key = (list: CashConcept[]) => [...list].sort().join(',');
</script>

<Field label="Concepto" id="search-concepto">
	<Select id="search-concepto" name="concepto" {value}>
		<option value="">Todos</option>
		<optgroup label="Pérdidas y ganancias">
			{#each lines as line (line.label)}
				<option value={key(line.concepts)}>{line.label}</option>
			{/each}
		</optgroup>
		<optgroup label="Depósitos">
			{#each rest as concept (concept)}
				<option value={concept}>{CASH_CONCEPT_LABELS[concept]}</option>
			{/each}
		</optgroup>
	</Select>
</Field>
