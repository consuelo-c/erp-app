<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import { latestCuadreWarning, type LatestCuadre } from '#lib/latest-cuadre.ts';

	type Props = {
		line: LatestCuadre | null;
		date: string;
		recordedSequence?: number | null;
	};

	let { line, date, recordedSequence = null }: Props = $props();

	const warning = $derived(latestCuadreWarning(line, date, recordedSequence));
</script>

{#if null !== warning}
	<Notice tone="warning">{warning}</Notice>
{/if}
