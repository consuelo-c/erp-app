<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import Icon from './Icon.svelte';

	type Props = HTMLButtonAttributes &
		HTMLAnchorAttributes & {
			icon: ComponentProps<typeof Icon>['name'];
			label: string;
			size?: 'lg';
		};

	let { icon, label, size, href, ...rest }: Props = $props();

	const classes = $derived(['icon-btn', size && `icon-btn--${size}`]);
</script>

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
	<a {...rest} {href} class={classes} aria-label={label} title={label}>
		<Icon name={icon} />
	</a>
{:else}
	<button type="button" {...rest} class={classes} aria-label={label} title={label}>
		<Icon name={icon} />
	</button>
{/if}

<style>
	.icon-btn {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		margin: -12px;
		color: inherit;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-input);
	}

	.icon-btn:disabled {
		color: var(--text-disabled);
		cursor: default;
	}

	.icon-btn:focus-visible {
		outline: none;
		box-shadow: var(--focus-ring);
	}

	.icon-btn:hover:not(:disabled) {
		background: var(--control-hover-bg);
	}

	.icon-btn:active:not(:disabled) {
		background: var(--control-pressed-bg);
	}

	.icon-btn--lg {
		min-width: var(--tap-min);
		min-height: var(--tap-min);
		margin: -11px;
	}
</style>
