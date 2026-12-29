<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	let { value = $bindable(), ...rest }: HTMLInputAttributes = $props();
</script>

<input {...rest} class="input" bind:value />

<style>
	.input {
		box-sizing: border-box;
		width: 100%;
		min-height: var(--tap-min);
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		outline: none;
		background: var(--control-bg);
		border: var(--border-w) solid var(--field-border);
		border-radius: var(--radius-input);
		box-shadow: var(--field-shadow);
	}

	.input:focus-visible {
		box-shadow: var(--field-shadow), var(--focus-ring);
	}

	.input:disabled {
		color: var(--disabled-fg);
		text-decoration: line-through;
		cursor: not-allowed;
		background: var(--disabled-bg);
		border-color: var(--disabled-border);
		border-style: dashed;
		box-shadow: none;
	}

	.input[aria-invalid='true'] {
		border-color: var(--message-error-fg);
	}

	.input[aria-invalid='true']:focus-visible {
		outline: var(--border-w-strong) solid var(--message-error-fg);
		outline-offset: var(--space-1);
	}
</style>
