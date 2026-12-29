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
		gap: var(--space-3);
		align-items: center;
		min-height: var(--tap-min);
		padding: var(--chip-pad-md);
		margin: 0;
		font: 600 var(--text-base) / 1.2 var(--font-sans);
		color: var(--text-body);
		white-space: nowrap;
		cursor: pointer;
		user-select: none;
		background: var(--control-bg);
		border: var(--border-w-strong) solid var(--control-border);
		border-radius: var(--radius-pill);
	}

	/* The empty ring of an unselected choice; a selected one fills it with a yellow ✓. */
	.chip::before {
		box-sizing: border-box;
		display: grid;
		flex: none;
		place-content: center;
		width: 20px;
		height: 20px;
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		line-height: 1;
		content: '';
		border: var(--border-w-strong) solid var(--control-border);
		border-radius: var(--radius-round);
	}

	.chip:hover {
		background: var(--control-hover-bg);
		border-color: var(--border-strong);
	}

	.chip:active {
		background: var(--control-pressed-bg);
	}

	.chip:has(input:checked) {
		font-weight: var(--weight-bold);
		color: var(--selected-fg);
		background: var(--selected-bg);
		border-color: var(--selected-border);
	}

	.chip:has(input:checked)::before {
		color: var(--selected-bg);
		content: '✓';
		background: var(--selected-mark);
		border-color: var(--selected-mark);
	}

	.chip--error,
	.chip--error:hover,
	.chip--error:active,
	.chip--error:has(input:checked) {
		color: var(--message-error-fg);
		background: var(--message-error-bg);
		border-color: var(--message-error-fg);
	}

	.chip--error::before {
		border-color: var(--message-error-fg);
	}

	.chip--error:has(input:checked)::before {
		color: var(--message-error-bg);
		background: var(--message-error-fg);
		border-color: var(--message-error-fg);
	}

	.chip:has(input:disabled) {
		color: var(--disabled-fg);
		text-decoration: line-through;
		pointer-events: none;
		cursor: not-allowed;
		background: var(--disabled-bg);
		border-color: var(--disabled-border);
		border-style: dashed;
	}

	.chip:has(input:focus-visible) {
		box-shadow: var(--focus-ring);
	}

	.chip input {
		position: absolute;
		pointer-events: none;
		opacity: 0;
	}
</style>
