<script lang="ts">
	import Chip from '$lib/components/Chip.svelte';
	import { ROLE_LABELS } from '$lib/labels';

	let { chosen, error }: { chosen: readonly string[]; error?: string } = $props();
</script>

<fieldset class="roles">
	<legend class="roles__legend">Roles</legend>
	<div class="chip-row roles__chips">
		{#each Object.entries(ROLE_LABELS) as [role, label] (role)}
			<Chip name="roles" value={role} {label} checked={chosen.includes(role)} />
		{/each}
	</div>
	{#if error}
		<p class="roles__error">{error}</p>
	{/if}
</fieldset>

<style>
	.roles {
		min-width: 0;
		padding: 0;
		margin: 0;
		border: 0;
	}

	.roles__legend {
		padding: 0;
		margin-bottom: var(--space-3);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.roles__error {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--error-fg);
	}

	.roles__chips {
		flex-wrap: wrap;
	}
</style>
