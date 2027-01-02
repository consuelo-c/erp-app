<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';

	type Props = HTMLAnchorAttributes & { href: string; children: Snippet };

	let { href, children, ...rest }: Props = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the page resolves it -->
<a class="pill" {href} {...rest}>{@render children()}</a>

<style>
	.pill {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		padding: var(--space-2) var(--space-5);
		font-size: var(--text-row-secondary);
		color: var(--text-body);
		text-decoration: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-strong);
		border-radius: var(--radius-pill);
	}
</style>
