<script lang="ts">
	import Chip from '#lib/components/Chip.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import { ROLE_LABELS } from '#lib/labels.ts';

	let { chosen, error }: { chosen: readonly string[]; error?: string } = $props();
</script>

<Choice legend="Roles" layout="none" {error}>
	<div class="chip-row roles__chips">
		{#each Object.entries(ROLE_LABELS) as [role, label] (role)}
			<Chip name="roles" value={role} {label} checked={chosen.includes(role)} />
		{/each}
	</div>
</Choice>

<style>
	.roles__chips {
		flex-wrap: wrap;
	}
</style>
