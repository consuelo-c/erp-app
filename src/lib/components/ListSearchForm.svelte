<script lang="ts">
	import type { Snippet } from 'svelte';
	import Field from './Field.svelte';
	import Icon from './Icon.svelte';
	import Input from './Input.svelte';

	// A list's one search form, always visible: the text and an icon-only «Buscar» on one row,
	// «Desde» and «Hasta» below, then the list's own filters in `children`. A GET form, so a search
	// is a URL. Both dates are always posted, an empty one meaning no bound. Without `textLabel`,
	// a report's range: only the dates, with «Buscar» beside them. `textRowField`, a list's field
	// that goes on the text row on desktop and on its own row below the text on a phone.
	interface Props {
		textLabel?: string;
		placeholder?: string;
		text?: string;
		from: string | undefined;
		to: string | undefined;
		textRowField?: Snippet;
		children?: Snippet;
	}

	let { textLabel, placeholder, text, from, to, textRowField, children }: Props = $props();
</script>

{#snippet submit()}
	<button class="search-form__submit" type="submit" aria-label="Buscar" title="Buscar">
		<Icon name="search" />
	</button>
{/snippet}

<form class="search-form" method="GET" data-sveltekit-keepfocus data-sveltekit-noscroll>
	{#if undefined !== textLabel}
		<div class={['search-form__row', textRowField && 'search-form__row--with-field']}>
			<Field label={textLabel} id="search-texto">
				<Input id="search-texto" name="texto" type="search" {placeholder} value={text ?? ''} />
			</Field>{#if textRowField}
				<div class="search-form__extra">{@render textRowField()}</div>
			{/if}
			{@render submit()}
		</div>
	{/if}
	<div class="search-form__row">
		<Field label="Desde" id="search-desde">
			<Input id="search-desde" name="desde" type="date" value={from ?? ''} />
		</Field>
		<Field label="Hasta" id="search-hasta">
			<Input id="search-hasta" name="hasta" type="date" value={to ?? ''} />
		</Field>
		{#if undefined === textLabel}{@render submit()}{/if}
	</div>
	{@render children?.()}
</form>

<style>
	.search-form {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
		margin-bottom: var(--space-7);
	}

	.search-form__row {
		display: flex;
		gap: var(--control-gap);
		align-items: flex-end;
	}

	.search-form__row > :global(*) {
		flex: 1;
	}

	/* A square at the foot of the row, level with the input beside it. */
	.search-form__row > .search-form__submit {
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

	/* A phone: the text and «Buscar» on the row, the extra field wrapped onto its own row below. */
	.search-form__row--with-field {
		flex-wrap: wrap;
		row-gap: var(--field-gap);
	}

	.search-form__row > .search-form__extra {
		flex-basis: 100%;
		order: 1;
	}

	@container (width >= 1024px) {
		.search-form__row--with-field {
			flex-wrap: nowrap;
		}

		.search-form__row > .search-form__extra {
			flex-basis: 0;
			order: 0;
		}
	}
</style>
