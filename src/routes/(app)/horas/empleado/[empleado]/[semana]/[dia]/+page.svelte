<script lang="ts">
	import EmployeeHours from '../../../EmployeeHours.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<EmployeeHours {data} {form} />
