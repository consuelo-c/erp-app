<script lang="ts">
	import TeamHours from '../TeamHours.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<TeamHours {data} />
