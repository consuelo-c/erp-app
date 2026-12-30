<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		tone: 'error' | 'info' | 'success' | 'warning';
		strong?: boolean;
		children: Snippet;
	}

	let { tone, strong = false, children }: Props = $props();
</script>

<div class={['notice', `notice--${tone}`, strong && 'notice--strong']} role="alert">
	{@render children()}
</div>

<style>
	.notice {
		padding: var(--space-5) var(--space-6);
		font: var(--weight-semibold) var(--text-sm) / 1.4 var(--font-sans);
		border: var(--border-w) solid;
		border-radius: var(--radius-md);
	}

	.notice--warning {
		color: var(--message-warning-fg);
		background: var(--message-warning-bg);
		border-color: var(--message-warning-bg);
	}

	.notice--error {
		color: var(--message-error-fg);
		background: var(--message-error-bg);
		border-color: var(--message-error-bg);
	}

	.notice--success {
		color: var(--message-success-fg);
		background: var(--message-success-bg);
		border-color: var(--message-success-bg);
	}

	.notice--info {
		color: var(--message-info-fg);
		background: var(--message-info-bg);
		border-color: var(--message-info-bg);
	}

	.notice--strong {
		font-weight: var(--weight-bold);
	}
</style>
