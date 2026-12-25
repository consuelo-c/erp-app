<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		header?: Snippet;
		children?: Snippet;
		footer?: Snippet;
	}

	let { header, children, footer }: Props = $props();
</script>

<div class="screen">
	{@render header?.()}
	<main id="main" class="screen__body" tabindex="-1">{@render children?.()}</main>
	{#if footer}
		<div class="screen__footer">{@render footer()}</div>
	{/if}
</div>

<style>
	.screen {
		display: flex;
		flex-direction: column;
	}

	.screen__body,
	.screen__footer {
		padding-inline: max(
			var(--screen-pad-x),
			calc((100% - var(--content-max-w)) / 2 + var(--screen-pad-x))
		);
	}

	.screen__body {
		padding-block: var(--space-8) var(--space-12);
	}

	.screen__footer {
		flex: none;
		padding-block: var(--space-7) var(--space-11);
		background: var(--surface-card);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	@container (width >= 1024px) {
		.screen__footer {
			display: flex;
			flex-direction: column;
			align-items: flex-end;
		}
	}
</style>
