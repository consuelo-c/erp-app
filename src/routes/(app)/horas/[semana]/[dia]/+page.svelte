<script lang="ts">
	import MyHours from '../../MyHours.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<MyHours {data} {form} />
