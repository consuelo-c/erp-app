<script lang="ts">
	import type { Snippet } from 'svelte';
	import { clearOnEdit } from '#lib/form-errors.svelte.ts';

	interface Props {
		label: string;
		id: string;
		hint?: string | Snippet;
		error?: string | Snippet;
		children: Snippet;
	}

	let { label, id, hint, error, children }: Props = $props();

	const edit = clearOnEdit(() => error);
</script>

<div class={['field', error && 'field--invalid']} oninput={edit} onchange={edit}>
	<label class="field__label" for={id}>{label}</label>
	{@render children()}
	{#if error}
		<p class="field__error">{@render message(error)}</p>
	{:else if hint}
		<p class="field__hint">{@render message(hint)}</p>
	{/if}
</div>

{#snippet message(content: string | Snippet)}
	{#if 'string' === typeof content}{content}{:else}{@render content()}{/if}
{/snippet}

<style>
	.field {
		flex: 1;
		min-width: 0;
	}

	.field--invalid :global(:is(.input, .select, .textarea)) {
		border-color: var(--error-fg);
	}

	.field__label {
		display: block;
		margin-bottom: var(--space-3);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.field__hint {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-style: italic;
		color: var(--text-secondary);
	}

	.field__error {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--error-fg);
	}
</style>
