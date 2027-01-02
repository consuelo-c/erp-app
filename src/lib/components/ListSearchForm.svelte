<script lang="ts">
	import type { Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Field from './Field.svelte';
	import Input from './Input.svelte';
	import SearchInput from './SearchInput.svelte';

	interface DateRange {
		from: string | undefined;
		to: string | undefined;
		fromLabel?: string;
		toLabel?: string;
		isRequired?: boolean;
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
		kept?: Record<string, string | undefined>;
		allDatesLabel?: string;
		clearHref?: string;
		fieldNames?: string[];
	}

	let {
		dates,
		text,
		fields,
		kept = {},
		allDatesLabel = 'Todas las fechas',
		clearHref,
		fieldNames = []
	}: Props = $props();

	const keptParameters = $derived(
		Object.entries(kept).filter((entry): entry is [string, string] => undefined !== entry[1])
	);
	const canShowAllDates = $derived(
		undefined !== dates && !dates.isRequired && Boolean(dates.from || dates.to)
	);
	const allDatesHref = $derived.by(() => {
		const others = [...page.url.searchParams].filter(
			([name]) => !['pagina', 'desde', 'hasta'].includes(name)
		);
		return `?${new URLSearchParams([...others, ['desde', ''], ['hasta', '']])}`;
	});

	function showAllDates(event: MouseEvent) {
		if (!form) {
			return;
		}
		event.preventDefault();
		for (const name of ['desde', 'hasta']) {
			const input = form.elements.namedItem(name);
			if (input instanceof HTMLInputElement) {
				input.value = '';
			}
		}
		form.requestSubmit();
	}

	let form: HTMLFormElement | undefined = $state();

	const ownNames = $derived([
		...(dates ? ['desde', 'hasta'] : []),
		...(text ? ['texto'] : []),
		...fieldNames
	]);
	const hasFilters = $derived(
		[...page.url.searchParams].some(([name, value]) => '' !== value && ownNames.includes(name))
	);
	const hasFieldsRow = $derived(undefined !== text || undefined !== fields);

	let appliedSearch = '';
	let isSearchChanged = $state(false);

	function readSearch(searchForm: HTMLFormElement): string {
		const values = Array.from(new FormData(searchForm), ([name, value]) => [name, String(value)]);
		return new URLSearchParams(values).toString();
	}

	function compareWithApplied() {
		if (form) {
			isSearchChanged = readSearch(form) !== appliedSearch;
		}
	}

	afterNavigate(() => {
		if (form) {
			appliedSearch = readSearch(form);
		}
		isSearchChanged = false;
	});
</script>

{#snippet allDates()}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a query-only href keeps the current route -->
	<a class="search-form__all-dates link" href={allDatesHref} onclick={showAllDates}>
		{allDatesLabel}
	</a>
{/snippet}

<form
	class="search-form"
	method="GET"
	novalidate
	bind:this={form}
	oninput={compareWithApplied}
	onchange={compareWithApplied}
>
	{#each keptParameters as [name, value] (name)}
		<input type="hidden" {name} {value} />
	{/each}
	<div class="search-form__head">
		<span class="search-form__title">Filtros</span>
		{#if clearHref && hasFilters}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the screen resolves its own target -->
			<a class="search-form__clear link" href={clearHref}>Limpiar filtros</a>
		{/if}
	</div>
	{#if dates}
		<div class="search-form__row search-form__row--dates">
			<Field label={dates.fromLabel ?? 'Desde'} id="search-desde">
				<Input id="search-desde" name="desde" type="date" value={dates.from ?? ''} />
			</Field>
			<Field
				label={dates.toLabel ?? 'Hasta'}
				id="search-hasta"
				aside={canShowAllDates ? allDates : undefined}
			>
				<Input id="search-hasta" name="hasta" type="date" value={dates.to ?? ''} />
			</Field>
		</div>
	{/if}
	{#if hasFieldsRow}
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
		</div>
	{/if}
	<div class="search-form__actions">
		<button
			class={['search-form__submit', isSearchChanged && 'search-form__submit--changed']}
			type="submit"
		>
			Buscar
		</button>
	</div>
</form>

<style>
	.search-form {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
		margin-bottom: var(--space-7);
	}

	.search-form__head {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		min-height: var(--tap-min);
		margin-block: calc(-1 * var(--space-3));
	}

	.search-form__title {
		font: var(--type-form-label);
		color: var(--text-body);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.search-form__clear {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap-min);
		font-size: var(--text-label);
	}

	.search-form__all-dates {
		display: inline-block;
		padding-block: var(--space-3);
		margin-block: calc(-1 * var(--space-3));
		font-size: var(--text-label);
		line-height: 1;
		white-space: nowrap;
	}

	.search-form > .search-form__row--dates {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--control-gap);
	}

	@media (width <= 359px) {
		.search-form > .search-form__row--dates {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.search-form > .search-form__row--fields {
		display: flex;
		flex-wrap: wrap;
		gap: var(--field-gap) var(--control-gap);
		align-items: flex-end;
	}

	.search-form > .search-form__row--fields > :global(*) {
		flex: 1 1 12rem;
		min-width: 0;
	}

	.search-form > .search-form__row--fields > :global(:first-child) {
		flex: 1000 1 14rem;
	}

	.search-form > .search-form__row--fields > :global(.chip),
	.search-form > .search-form__row--fields > :global(.field:has(.chip)) {
		flex: none;
	}

	.search-form > .search-form__row--fields :global(.chip) {
		min-height: var(--tap-min);
	}

	.search-form > .search-form__actions {
		display: flex;
		justify-content: flex-end;
	}

	@media (width <= 639px) {
		.search-form > .search-form__actions > .search-form__submit {
			flex: 1;
		}
	}

	.search-form > .search-form__actions > .search-form__submit {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		height: var(--tap-min);
		padding: 0 var(--space-7);
		margin: 0;
		font: var(--weight-semibold) var(--text-input) / 1.2 var(--font-sans);
		color: var(--text-body);
		cursor: pointer;
		background: transparent;
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.search-form > .search-form__actions > .search-form__submit:hover {
		background: var(--control-hover-bg);
	}

	.search-form > .search-form__actions > .search-form__submit:active {
		background: var(--control-pressed-bg);
	}

	.search-form > .search-form__actions > .search-form__submit--changed {
		color: var(--action-primary-fg);
		outline: var(--border-w-strong) solid var(--message-success-fg);
		background: var(--action-primary-bg);
		border-color: var(--action-primary-bg);
	}

	.search-form > .search-form__actions > .search-form__submit--changed:hover {
		background: var(--action-primary-bg-hover);
		border-color: var(--action-primary-bg-hover);
	}

	.search-form > .search-form__actions > .search-form__submit--changed:active {
		background: var(--action-primary-bg-pressed);
		border-color: var(--action-primary-bg-pressed);
	}

	.search-form > .search-form__actions > .search-form__submit:focus-visible {
		outline: none;
		box-shadow: var(--focus-ring);
	}
</style>
