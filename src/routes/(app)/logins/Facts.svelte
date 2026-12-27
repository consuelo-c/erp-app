<script lang="ts">
	let { rows }: { rows: [label: string, value: string, href?: string][] } = $props();
</script>

<dl class="facts">
	{#each rows as [label, value, href] (label)}
		<div class="facts__row">
			<dt>{label}</dt>
			<dd>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
				{#if href}<a {href}>{value}</a>{:else}{value}{/if}
			</dd>
		</div>
	{/each}
</dl>

<style>
	.facts {
		margin: 0 0 var(--field-gap);
	}

	.facts__row {
		display: flex;
		justify-content: space-between;
		padding: var(--space-4) 0;
	}

	.facts dt {
		color: var(--text-secondary);
	}

	.facts dd {
		margin: 0;
		font-weight: var(--weight-semibold);
	}
</style>
