<script lang="ts">
	import Settlement from '../../../Settlement.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<Settlement {data} {form} />
