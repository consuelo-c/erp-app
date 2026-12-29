<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	let { value = $bindable(), ...rest }: HTMLInputAttributes = $props();
</script>

<input {...rest} class="input" bind:value />

<style>
	.input {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		outline: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.input:focus-visible {
		box-shadow: var(--focus-ring);
	}

	.input[aria-invalid='true'] {
		border-color: var(--message-error-fg);
	}

	.input[aria-invalid='true']:focus-visible {
		outline: var(--border-w-strong) solid var(--message-error-fg);
		outline-offset: var(--space-1);
	}
</style>
