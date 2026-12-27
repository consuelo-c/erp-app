<script lang="ts">
	import type { Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Field from './Field.svelte';
	import Input from './Input.svelte';
	import SearchInput from './SearchInput.svelte';
	import { searchFormPrototype } from '#lib/prototype-search-form.svelte.ts';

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
		isCompact?: boolean;
	}

	let {
		dates,
		text,
		fields,
		kept = {},
		allDatesLabel = 'Todas las fechas',
		isCompact = false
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

	// PROTOTYPE (#1318)
	const variant = $derived(searchFormPrototype.variant);
	const NOT_FILTERS = ['pagina', 'restaurado', 'orden', 'dir', 'variant'];
	const hasFilters = $derived(
		[...page.url.searchParams].some(([name, value]) => !NOT_FILTERS.includes(name) && '' !== value)
	);

	const hasLastRow = $derived(undefined !== text || undefined !== fields);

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

{#snippet submit()}
	<button
		class={['search-form__submit', isSearchChanged && 'search-form__submit--changed']}
		type="submit"
	>
		Buscar
	</button>
{/snippet}

{#snippet allDates()}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a query-only href keeps the current route -->
	<a class="search-form__all-dates link" href={allDatesHref} onclick={showAllDates}>
		{allDatesLabel}
	</a>
{/snippet}

{#snippet dateFields(range: DateRange)}
	<Field label={range.fromLabel ?? 'Desde'} id="search-desde">
		<Input id="search-desde" name="desde" type="date" value={range.from ?? ''} />
	</Field>
	<Field label={range.toLabel ?? 'Hasta'} id="search-hasta">
		<Input id="search-hasta" name="hasta" type="date" value={range.to ?? ''} />
	</Field>
	{#if canShowAllDates}{@render allDates()}{/if}
{/snippet}

{#snippet textField(textInput: TextField)}
	<Field label={textInput.label} id="search-texto">
		<SearchInput
			id="search-texto"
			name="texto"
			placeholder={textInput.placeholder}
			value={textInput.value ?? ''}
			onclear={() => form?.requestSubmit()}
		/>
	</Field>
{/snippet}


{#snippet protoAllDates()}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
	<a class="proto-eyebrow link" href={allDatesHref} onclick={showAllDates}>{allDatesLabel}</a>
{/snippet}

{#snippet protoDates(range: DateRange)}
	<div class="proto-dates">
		<Field label={range.fromLabel ?? 'Desde'} id="search-desde">
			<Input id="search-desde" name="desde" type="date" value={range.from ?? ''} />
		</Field>
		<Field
			label={range.toLabel ?? 'Hasta'}
			id="search-hasta"
			aside={canShowAllDates ? protoAllDates : undefined}
		>
			<Input id="search-hasta" name="hasta" type="date" value={range.to ?? ''} />
		</Field>
	</div>
{/snippet}

{#snippet protoClear(extra = '')}
	{#if hasFilters}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
		<a class={['proto-clear', extra]} href="?limpiar">Limpiar filtros</a>
	{/if}
{/snippet}

{#snippet protoFields()}
	{#if text || fields}
		<div class="proto-fields">
			{#if text}{@render textField(text)}{/if}
			{@render fields?.()}
		</div>
	{/if}
{/snippet}

{#if 'Hoy' !== variant}
	<form
		class={['proto-form', `proto-form--${variant}`]}
		method="GET"
		novalidate
		bind:this={form}
		oninput={compareWithApplied}
		onchange={compareWithApplied}
	>
		{#each keptParameters as [name, value] (name)}
			<input type="hidden" {name} {value} />
		{/each}
		{#if 'A' === variant}
			{#if hasFilters}<div class="proto-row proto-row--end">{@render protoClear()}</div>{/if}
			{#if dates}{@render protoDates(dates)}{/if}
			{@render protoFields()}
			<div class="proto-row proto-row--end">{@render submit()}</div>
		{:else if 'B' === variant}
			<div class="proto-b-body">
				{#if dates}{@render protoDates(dates)}{/if}
				{@render protoFields()}
			</div>
			<div class="proto-row proto-row--split">
				{@render protoClear()}
				<span class="proto-spacer"></span>
				{@render submit()}
			</div>
		{:else if 'D' === variant}
			<div class="proto-head proto-head--start">
				<span class="proto-title">Filtros</span>
				{#if hasFilters}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
					<a class="proto-clear-link link" href="?limpiar">Limpiar filtros</a>
				{/if}
			</div>
			{#if dates}{@render protoDates(dates)}{/if}
			{@render protoFields()}
			<div class="proto-row proto-row--end proto-row--full-phone">{@render submit()}</div>
		{:else}
			<div class="proto-head">
				<span class="proto-title">Filtros</span>
				{@render protoClear('proto-clear--small')}
			</div>
			{#if dates}{@render protoDates(dates)}{/if}
			{@render protoFields()}
			<div class="proto-row proto-row--end proto-row--full-phone">{@render submit()}</div>
		{/if}
	</form>
{:else}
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
	{#if isCompact && dates && text}
		<div class="search-form__row search-form__row--compact">
			{@render textField(text)}
			{@render dateFields(dates)}
			{#if !fields}{@render submit()}{/if}
		</div>
		{#if fields}
			<div class="search-form__row search-form__row--chips">
				{@render fields()}
				{@render submit()}
			</div>
		{/if}
	{:else}
		{#if dates}
			<div class="search-form__row search-form__row--dates">
				{@render dateFields(dates)}
				{#if !hasLastRow}{@render submit()}{/if}
			</div>
		{/if}
		{#if hasLastRow || !dates}
			<div
				class={['search-form__row', 'search-form__row--fields', text && 'search-form__row--text']}
			>
				{#if text}{@render textField(text)}{/if}
				{@render fields?.()}
				{@render submit()}
			</div>
		{/if}
	{/if}
</form>
{/if}

<style>

	/* PROTOTYPE (#1318) */
	.proto-form {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
		margin-bottom: var(--space-7);
	}

	.proto-row {
		display: flex;
		gap: var(--control-gap);
		align-items: center;
	}

	.proto-row--end {
		justify-content: flex-end;
	}

	.proto-spacer {
		flex: 1;
	}

	.proto-dates {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--control-gap);
	}

	.proto-fields {
		display: flex;
		flex-wrap: wrap;
		gap: var(--field-gap) var(--control-gap);
		align-items: flex-end;
	}

	.proto-fields > :global(*) {
		flex: 1 1 12rem;
		min-width: 0;
	}

	.proto-fields > :global(:first-child) {
		flex: 1000 1 14rem;
	}

	.proto-fields > :global(.chip),
	.proto-fields > :global(.field:has(.chip)) {
		flex: none;
	}

	.proto-fields :global(.chip) {
		min-height: var(--tap-min);
	}

	.proto-eyebrow {
		font-size: var(--text-label);
		line-height: 1;
		white-space: nowrap;
	}

	.proto-clear {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: var(--tap-min);
		padding: 0 var(--space-6);
		font: var(--weight-semibold) var(--text-input) / 1.2 var(--font-sans);
		color: var(--text-body);
		text-decoration: none;
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.proto-clear:hover {
		background: var(--control-hover-bg);
	}

	.proto-clear--small {
		height: auto;
		min-height: var(--space-14);
		font-size: var(--text-label);
	}

	.proto-form .search-form__submit {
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

	.proto-form .search-form__submit--changed {
		color: var(--action-primary-fg);
		background: var(--action-primary-bg);
		border-color: var(--action-primary-bg);
	}

	/* B: dates and text share a row on desktop, actions in a footer */
	.proto-b-body {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
	}

	.proto-form--B .proto-row--split {
		padding-top: var(--space-5);
		border-top: var(--border-w) solid var(--border-subtle, var(--control-border));
	}

	@media (min-width: 1024px) {
		.proto-b-body {
			display: grid;
			grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
			gap: var(--control-gap);
			align-items: end;
		}
	}

	/* C: a framed panel with a header */
	.proto-form--C {
		padding: var(--space-6);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-card, var(--radius-input));
	}

	.proto-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: var(--tap-min);
		margin: calc(-1 * var(--space-3)) 0 calc(-1 * var(--space-3));
	}

	.proto-head--start {
		gap: var(--space-5);
		justify-content: flex-start;
	}

	.proto-clear-link {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap-min);
		font-size: var(--text-label);
	}

	.proto-title {
		font: var(--type-form-label);
		color: var(--brand-ink);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	@media (max-width: 639px) {
		.proto-row--full-phone > .search-form__submit {
			flex: 1;
		}
	}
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

	.search-form > .search-form__row--text > :global(*) {
		flex: 1 1 auto;
	}

	.search-form > .search-form__row--text > :global(:first-child) {
		flex: 1000 1 12rem;
	}

	.search-form > .search-form__row--compact {
		flex-wrap: wrap;
		row-gap: var(--field-gap);
	}

	.search-form > .search-form__row--chips {
		justify-content: space-between;
	}

	.search-form > .search-form__row--chips > :global(*) {
		flex: none;
	}

	.search-form > .search-form__row--compact > :global(*) {
		flex: 1 1 11rem;
	}

	.search-form > .search-form__row--compact > :global(:first-child) {
		flex: 1000 1 14rem;
	}

	.search-form > .search-form__row > .search-form__all-dates {
		display: inline-flex;
		flex: none;
		align-items: center;
		min-height: var(--tap-min);
		font-size: var(--text-label);
		white-space: nowrap;
	}

	.search-form > .search-form__row > .search-form__submit {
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

	.search-form > .search-form__row > .search-form__submit:hover {
		background: var(--control-hover-bg);
	}

	.search-form > .search-form__row > .search-form__submit:active {
		background: var(--control-pressed-bg);
	}

	.search-form > .search-form__row > .search-form__submit--changed {
		color: var(--action-primary-fg);
		outline: var(--border-w-strong) solid var(--success-fg);
		background: var(--action-primary-bg);
		border-color: var(--action-primary-bg);
	}

	.search-form > .search-form__row > .search-form__submit--changed:hover {
		background: var(--action-primary-bg-hover);
		border-color: var(--action-primary-bg-hover);
	}

	.search-form > .search-form__row > .search-form__submit--changed:active {
		background: var(--action-primary-bg-pressed);
		border-color: var(--action-primary-bg-pressed);
	}

	.search-form > .search-form__row > .search-form__submit:focus-visible {
		outline: none;
		box-shadow: var(--focus-ring);
	}
</style>
