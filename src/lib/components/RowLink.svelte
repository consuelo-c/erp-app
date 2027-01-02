<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		href?: string;
		expanded?: boolean;
		onclick?: () => void;
		children: Snippet;
	}

	let { href, expanded, onclick, children }: Props = $props();
</script>

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the page resolves it -->
	<a class="row-link" {href}>{@render children()}</a>
{:else}
	<button type="button" class="row-link" aria-expanded={expanded} {onclick}>
		{@render children()}
	</button>
{/if}

<style>
	.row-link {
		padding: 0;
		font: inherit;
		font-weight: var(--row-link-weight, inherit);
		color: inherit;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}
</style>
