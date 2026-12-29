<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = HTMLInputAttributes & {
		label: string;
		type?: 'checkbox' | 'radio';
		tone?: 'error';
	};

	let { label, type = 'checkbox', tone, checked = $bindable(false), ...rest }: Props = $props();
</script>

<label class={['chip', tone && `chip--${tone}`]}>
	{#if 'radio' === type}
		<input {...rest} type="radio" {checked} />{label}
	{:else}
		<input {...rest} type="checkbox" bind:checked />{label}
	{/if}
</label>

<style>
	.chip {
		position: relative;
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		min-height: 44px;
		padding: var(--chip-pad-md);
		margin: 0;
		font: 500 var(--text-base) / 1.2 var(--font-sans);
		color: var(--text-body);
		white-space: nowrap;
		cursor: pointer;
		user-select: none;
		background: var(--control-bg);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.chip:hover {
		background: var(--control-hover-bg);
		border-color: var(--text-body);
	}

	.chip:active {
		background: var(--control-pressed-bg);
	}

	.chip:has(input:checked)::before {
		margin-right: var(--space-2);
		content: '✓';
	}

	.chip:has(input:checked) {
		font-weight: var(--weight-semibold);
		color: var(--selected-fg);
		background: var(--selected-bg);
		border-color: var(--selected-border);
		box-shadow: inset 0 0 0 var(--border-w-hair) var(--selected-border);
	}

	.chip--error,
	.chip--error:hover,
	.chip--error:active,
	.chip--error:has(input:checked) {
		color: var(--message-error-fg);
		background: var(--message-error-bg);
		border-color: var(--message-error-fg);
	}

	.chip--error:has(input:checked) {
		box-shadow: inset 0 0 0 var(--border-w-hair) var(--message-error-fg);
	}

	.chip:has(input:disabled) {
		color: var(--text-disabled);
		pointer-events: none;
		cursor: default;
		background: var(--disabled-bg);
		border-color: var(--border-default);
		box-shadow: none;
	}

	.chip:has(input:focus-visible) {
		box-shadow: var(--focus-ring);
	}

	.chip:has(input:checked:focus-visible) {
		box-shadow:
			inset 0 0 0 var(--border-w-hair) var(--selected-border),
			var(--focus-ring);
	}

	.chip--error:has(input:checked:focus-visible) {
		box-shadow:
			inset 0 0 0 var(--border-w-hair) var(--message-error-fg),
			var(--focus-ring);
	}

	.chip input {
		position: absolute;
		pointer-events: none;
		opacity: 0;
	}
</style>
