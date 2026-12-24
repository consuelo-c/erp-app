<script lang="ts">
	import ActionMenu, { type MenuAction } from './ActionMenu.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		label: string;
		href?: string;
		onclick?: () => void;
		more?: MenuAction[];
	}

	let { label, href, onclick, more = [] }: Props = $props();
</script>

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
	<a class="list-action" {href}>
		<Icon name="plus" /><span class="list-action__label">{label}</span>
	</a>
{:else}
	<button type="button" class="list-action" {onclick}>
		<Icon name="plus" /><span class="list-action__label">{label}</span>
	</button>
{/if}
<ActionMenu actions={more} />

<style>
	.list-action {
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		min-width: 0;
		max-width: 100%;
		height: 44px;
		padding: 0 var(--space-6);
		font: var(--weight-semibold) var(--text-base) / 1.2 var(--font-sans);
		color: var(--action-primary-fg);
		text-decoration: none;
		cursor: pointer;
		background: var(--action-primary-bg);
		border: 0;
		border-radius: var(--radius-input);
	}

	.list-action:hover {
		background: var(--action-primary-bg-hover);
	}

	.list-action:active {
		background: var(--action-primary-bg-pressed);
	}

	.list-action:focus-visible {
		outline: none;
		box-shadow: var(--focus-ring);
	}

	.list-action__label {
		max-width: 20ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.list-action :global(svg) {
		flex: none;
		width: 1.1em;
		height: 1.1em;
	}
</style>
