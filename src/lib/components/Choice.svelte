<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLFieldsetAttributes } from 'svelte/elements';
	import { clearOnEdit } from '#lib/form-errors.svelte.ts';

	type Props = HTMLFieldsetAttributes & {
		legend?: string;
		layout?: 'grid' | 'scroll' | 'stack' | 'none';
		hint?: string;
		strongHint?: boolean;
		error?: string;
		children: Snippet;
	};

	let {
		legend,
		layout = 'grid',
		hint,
		strongHint = false,
		error,
		children,
		...rest
	}: Props = $props();

	const edit = clearOnEdit(() => error);

	const OPTIONS_CLASSES = {
		grid: 'choice__options choice__bar',
		scroll: 'chip-row',
		stack: 'choice__stack'
	};
</script>

<fieldset {...rest} class={['choice', error && 'choice--invalid']} oninput={edit} onchange={edit}>
	{#if legend}
		<legend class="choice__legend">{legend}</legend>
	{/if}
	{#if 'none' === layout}
		{@render children()}
	{:else}
		<div class={[OPTIONS_CLASSES[layout], 'choice__group']}>{@render children()}</div>
	{/if}
	{#if error}
		<p class="choice__error">{error}</p>
	{:else if hint}
		<p class={['choice__hint', strongHint && 'choice__hint--strong']}>{hint}</p>
	{/if}
</fieldset>

<style>
	.choice {
		min-width: 0;
		padding: 0;
		margin: 0;
		border: 0;
	}

	.choice + :global(.choice) {
		margin-top: var(--space-12);
	}

	.choice__legend {
		padding: 0;
		margin-bottom: var(--space-4);
		font: var(--type-form-label);
		color: var(--text-body);
	}

	.choice__hint {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-style: italic;
		color: var(--text-secondary);
		text-wrap: pretty;
	}

	.choice__hint--strong {
		font-weight: var(--weight-semibold);
		color: var(--text-body);
	}

	.choice__error {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--message-error-fg);
	}

	.choice--invalid:not(:has(.choice__group)),
	.choice--invalid .choice__group {
		padding: var(--space-3);
		outline: var(--border-w-strong) solid var(--message-error-fg);
		outline-offset: calc(-1 * var(--border-w-strong));
		border-radius: var(--radius-input);
	}

	.choice__options {
		display: grid;
		grid-auto-columns: 1fr;
		grid-auto-flow: column;
		gap: var(--space-4);
	}

	.choice__bar {
		grid-auto-columns: minmax(0, 1fr);
		gap: 0;
	}

	.choice__bar > :global(.chip) {
		justify-content: center;
		min-height: var(--tap-min);
		margin-left: calc(-1 * var(--border-w));
		text-align: center;
		white-space: normal;
		border-radius: 0;
	}

	.choice__bar > :global(.chip:first-child) {
		margin-left: 0;
		border-radius: var(--radius-input) 0 0 var(--radius-input);
	}

	.choice__bar > :global(.chip:last-child) {
		border-radius: 0 var(--radius-input) var(--radius-input) 0;
	}

	.choice__bar > :global(.chip:only-child) {
		border-radius: var(--radius-input);
	}

	.choice__bar > :global(.chip:hover),
	.choice__bar > :global(.chip:has(input:checked)) {
		z-index: 1;
	}

	.choice__bar > :global(.chip:has(input:focus-visible)) {
		z-index: 2;
	}

	.choice__stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.choice__stack > :global(.chip) {
		min-height: var(--tap-min);
	}
</style>
