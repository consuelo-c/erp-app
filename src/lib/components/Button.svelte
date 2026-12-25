<script lang="ts">
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Props = HTMLButtonAttributes &
		HTMLAnchorAttributes & {
			variant?: 'primary' | 'secondary' | 'outlined';
			size?: 'xl' | 'md' | 'sm';
			inline?: boolean;
		};

	let { variant = 'primary', size, inline = false, href, children, ...rest }: Props = $props();

	const classes = $derived([
		'btn',
		'secondary' === variant && 'btn--secondary',
		'outlined' === variant && 'btn--outlined',
		size && `btn--${size}`,
		inline && 'btn--inline'
	]);
</script>

{#if href}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
	<a {...rest} {href} class={classes}>{@render children?.()}</a>
{:else}
	<button {...rest} class={classes}>{@render children?.()}</button>
{/if}

<style>
	.btn {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: center;
		width: 100%;
		padding: var(--space-8);
		margin: 0;
		font: var(--weight-bold) var(--text-lg) / 1.2 var(--font-sans);
		color: var(--action-primary-fg);
		text-align: center;
		text-decoration: none;
		cursor: pointer;
		user-select: none;
		background: var(--action-primary-bg);
		border: var(--border-w) solid var(--action-primary-bg);
		border-radius: var(--radius-card);
	}

	.btn--secondary {
		padding: var(--space-7);
		font-size: var(--text-input);
		font-weight: var(--weight-semibold);
		color: var(--brand-ink);
		background: transparent;
		border-color: transparent;
		border-radius: var(--radius-input);
	}

	.btn--outlined {
		font-weight: var(--weight-semibold);
		color: var(--brand-ink);
		background: var(--surface-card);
		border-color: var(--action-secondary-border);
	}

	.btn--xl {
		padding: var(--button-pad-xl);
		font-size: var(--text-button-xl);
	}

	.btn--md {
		padding: var(--space-7);
		font-size: var(--text-input);
	}

	.btn--sm {
		padding: var(--button-pad-sm);
		font-size: var(--text-sm);
	}

	.btn--inline {
		display: inline-flex;
		width: auto;
	}

	@container (width >= 1024px) {
		.btn {
			max-width: var(--button-max-w);
		}
	}

	.btn:focus-visible {
		outline: none;
		box-shadow: var(--focus-ring);
	}

	.btn:disabled,
	.btn[aria-disabled='true'] {
		color: var(--text-disabled);
		cursor: default;
		background: var(--neutral-50);
		border-color: var(--border-default);
	}

	.btn--secondary:disabled,
	.btn--secondary[aria-disabled='true'] {
		background: transparent;
		border-color: transparent;
	}

	.btn:hover:not(:disabled, [aria-disabled='true']) {
		background: var(--action-primary-bg-hover);
		border-color: var(--action-primary-bg-hover);
	}

	.btn:active:not(:disabled, [aria-disabled='true']) {
		background: var(--action-primary-bg-pressed);
		border-color: var(--action-primary-bg-pressed);
	}

	.btn--outlined:hover:not(:disabled, [aria-disabled='true']) {
		background: var(--control-hover-bg);
		border-color: var(--action-secondary-border);
	}

	.btn--outlined:active:not(:disabled, [aria-disabled='true']) {
		background: var(--control-pressed-bg);
		border-color: var(--action-secondary-border);
	}

	.btn--secondary:hover:not(:disabled, [aria-disabled='true']) {
		text-decoration: underline;
		background: var(--control-hover-bg);
		border-color: transparent;
	}

	.btn--secondary:active:not(:disabled, [aria-disabled='true']) {
		background: var(--control-pressed-bg);
		border-color: transparent;
	}
</style>
