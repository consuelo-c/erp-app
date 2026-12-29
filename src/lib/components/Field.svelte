<script lang="ts">
	import type { Snippet } from 'svelte';
	import { clearOnEdit } from '#lib/form-errors.svelte.ts';

	interface Props {
		label: string;
		id: string;
		hint?: string | Snippet;
		error?: string | Snippet;
		aside?: Snippet;
		children: Snippet;
	}

	let { label, id, hint, error, aside, children }: Props = $props();

	const edit = clearOnEdit(() => error);
</script>

<div class={['field', error && 'field--invalid']} oninput={edit} onchange={edit}>
	{#if aside}
		<div class="field__head">
			<label class="field__label" for={id}>{label}</label>
			{@render aside()}
		</div>
	{:else}
		<label class="field__label" for={id}>{label}</label>
	{/if}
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
		border-color: var(--message-error-fg);
	}

	.field__label {
		display: block;
		margin-bottom: var(--space-4);
		font: var(--type-form-label);
		color: var(--text-body);
	}

	.field__head {
		display: flex;
		gap: var(--space-3);
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: var(--space-4);
	}

	.field__head > .field__label {
		margin-bottom: 0;
	}

	.field__hint {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-style: italic;
		color: var(--text-secondary);
		text-wrap: pretty;
	}

	.field__error {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--message-error-fg);
	}
</style>
