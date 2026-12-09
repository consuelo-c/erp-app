<script lang="ts">
	import type { Snippet } from 'svelte';
	import Field from './Field.svelte';
	import Icon from './Icon.svelte';
	import Input from './Input.svelte';
	import SearchInput from './SearchInput.svelte';

	interface DateRange {
		from: string | undefined;
		to: string | undefined;
		fromLabel?: string;
		toLabel?: string;
	}

	interface TextField {
		label: string;
		placeholder?: string;
		value?: string;
	}

	interface Props {
		dates?: DateRange;
		text?: TextField;
		fields?: Snippet;
	}

	let { dates, text, fields }: Props = $props();

	let form: HTMLFormElement | undefined = $state();

	const hasLastRow = $derived(undefined !== text || undefined !== fields);
</script>

{#snippet submit()}
	<button class="search-form__submit" type="submit" aria-label="Buscar" title="Buscar">
		<Icon name="search" />
	</button>
{/snippet}

<form
	class="search-form"
	method="GET"
	bind:this={form}
	data-sveltekit-keepfocus
	data-sveltekit-noscroll
>
	{#if dates}
		<div class="search-form__row search-form__row--dates">
			<Field label={dates.fromLabel ?? 'Desde'} id="search-desde">
				<Input id="search-desde" name="desde" type="date" value={dates.from ?? ''} />
			</Field>
			<Field label={dates.toLabel ?? 'Hasta'} id="search-hasta">
				<Input id="search-hasta" name="hasta" type="date" value={dates.to ?? ''} />
			</Field>
			{#if !hasLastRow}{@render submit()}{/if}
		</div>
	{/if}
	{#if hasLastRow || !dates}
		<div class="search-form__row search-form__row--fields">
			{#if text}
				<Field label={text.label} id="search-texto">
					<SearchInput
						id="search-texto"
						name="texto"
						placeholder={text.placeholder}
						value={text.value ?? ''}
						onclear={() => form?.requestSubmit()}
					/>
				</Field>
			{/if}
			{@render fields?.()}
			{@render submit()}
		</div>
	{/if}
</form>

<style>
	.search-form {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
		margin-bottom: var(--space-7);
	}

	.search-form > .search-form__row {
		display: flex;
		gap: var(--control-gap);
		align-items: flex-end;
	}

	.search-form > .search-form__row--fields {
		flex-wrap: wrap;
		row-gap: var(--field-gap);
	}

	.search-form > .search-form__row > :global(*) {
		flex: 1 1 12rem;
		min-width: 0;
	}

	.search-form > .search-form__row--dates > :global(*) {
		flex-basis: 0;
	}

	.search-form > .search-form__row > .search-form__submit {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--tap-min);
		height: var(--tap-min);
		padding: 0;
		margin: 0;
		color: var(--text-body);
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	@media (hover: hover) {
		.search-form > .search-form__row > .search-form__submit:hover {
			background: var(--surface-subtle);
			border-color: var(--border-strong);
		}
	}

	.search-form > .search-form__row > .search-form__submit:focus-visible {
		outline: var(--border-w-strong) solid var(--border-strong);
		outline-offset: var(--space-1);
		border-color: var(--border-strong);
	}
</style>
