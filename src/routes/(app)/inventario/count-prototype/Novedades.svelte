<script lang="ts">
	// PROTOTYPE for #1204, throwaway: «En novedades» per kind, zeros hidden.
	import { formatInteger } from '#lib/format.ts';
	import type { Facts } from './state.svelte';

	let { facts }: { facts: Facts } = $props();

	const kinds = $derived(
		[
			['Perdidas', facts.lost],
			['Irrecuperables', facts.broken],
			['Recuperables', facts.repairable]
		].filter(([, units]) => 0 !== units) as [string, number][]
	);
</script>

{#if 0 === kinds.length}0{:else}{kinds
		.map(([label, units]) => `${formatInteger(units)} ${label.toLowerCase()}`)
		.join(' · ')}{/if}
