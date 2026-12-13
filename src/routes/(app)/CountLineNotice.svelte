<script lang="ts">
	import Notice from '$lib/components/Notice.svelte';
	import { countLineWarning, type CountLine } from '$lib/cash-line';

	type Props = {
		line: CountLine | null;
		date: string;
		recordedSequence?: number | null;
	};

	let { line, date, recordedSequence = null }: Props = $props();

	const warning = $derived(countLineWarning(line, date, recordedSequence));
</script>

{#if null !== warning}
	<Notice tone="warning">{warning}</Notice>
{/if}
