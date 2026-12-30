<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';

	let { value = $bindable(), rows = 3, ...rest }: HTMLTextareaAttributes = $props();
</script>

<textarea {...rest} {rows} class="textarea" bind:value></textarea>

<style>
	.textarea {
		box-sizing: border-box;
		display: block;
		width: 100%;
		min-height: calc(3lh + 2 * var(--space-6) + 2 * var(--border-w));
		max-height: calc(5lh + 2 * var(--space-6) + 2 * var(--border-w));
		padding: var(--space-6) var(--space-7);
		margin: 0;
		overflow-y: auto;
		font: var(--type-input);
		color: var(--text-body);
		field-sizing: content;
		resize: none;
		outline: none;
		background: var(--control-bg);
		border: var(--border-w) solid var(--field-border);
		border-radius: var(--radius-input);
		box-shadow: var(--field-shadow);
	}

	.textarea:focus-visible {
		box-shadow: var(--field-shadow), var(--focus-ring);
	}

	.textarea:disabled {
		color: var(--disabled-fg);
		text-decoration: line-through;
		cursor: not-allowed;
		background: var(--disabled-bg);
		border-color: var(--disabled-border);
		border-style: dashed;
		box-shadow: none;
	}

	.textarea[aria-invalid='true'] {
		border-color: var(--message-error-fg);
	}

	.textarea[aria-invalid='true']:focus-visible {
		outline: var(--border-w-strong) solid var(--message-error-fg);
		outline-offset: var(--space-1);
	}
</style>
