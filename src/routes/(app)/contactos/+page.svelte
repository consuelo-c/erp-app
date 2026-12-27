<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import SavedFilters from '#lib/components/SavedFilters.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { BANNED, contactBadges, EMPLOYEE_FILTER, noMatchText } from '#lib/contact-labels.ts';
	import ReachLines from '../ReachLines.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const isFiltered = $derived('' !== filters.search || undefined !== filters.label);
	const isEmpty = $derived(!isFiltered && 0 === data.contacts.length);

	const filterOptions = $derived([{ key: EMPLOYEE_FILTER, name: 'Empleado' }, ...data.labels]);
	const noneText = $derived(
		noMatchText(
			filters.search,
			filterOptions.find(({ key }) => key === filters.label)
		)
	);
	const countLabel = $derived.by(() => {
		const count = `${data.total} ${1 === data.total ? 'contacto' : 'contactos'}`;
		return 1 < data.pageCount ? `${count} · página ${filters.page} de ${data.pageCount}` : count;
	});

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}
</script>

<svelte:head>
	<title>Contactos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Contactos">
			{#snippet actions()}
				<ListAction label="Nuevo contacto" href={resolve('/(app)/contactos/nuevo')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if page.url.searchParams.has('guardado')}
		<div class="saved"><Notice tone="success">Contacto guardado con éxito</Notice></div>
	{/if}

	{#if isEmpty}
		<div class="empty">
			<p><strong>Aún no hay contactos</strong></p>
			<p class="meta">Crea el primero con Nuevo contacto.</p>
		</div>
	{:else}
		<ListSearchForm
			clearHref="{resolve('/(app)/contactos')}?limpiar"
			text={{
				label: 'Nombre, teléfono, usuario (WA) o NIT',
				placeholder: 'Ej. Restrepo, 310 442 o 900 123',
				value: filters.search
			}}
		>
			{#snippet fields()}
				<Field label="Etiqueta" id="search-etiqueta">
					<Select id="search-etiqueta" name="etiqueta" value={filters.label ?? ''}>
						<option value="">Todas</option>
						{#each filterOptions as { key, name } (key)}
							<option value={key} class:banned={BANNED === key}>{name}</option>
						{/each}
					</Select>
				</Field>
			{/snippet}
		</ListSearchForm>

		{#if 0 === data.contacts.length}
			<div class="none">
				{#if data.hasRestoredFilters}<SavedFilters />{/if}
				<p class="meta">{noneText}</p>
				<Button href="{resolve('/(app)/contactos')}?limpiar" variant="outlined" inline>
					Ver todos
				</Button>
			</div>
		{:else}
			<ul class="contacts">
				{#each data.contacts as contact (contact.id)}
					{@const { badges, more } = contactBadges(contact, data.labels)}
					<li class="contact">
						<a
							class="contact__open"
							href={resolve('/(app)/contactos/[id]', { id: String(contact.id) })}
						>
							<span class="contact__name">
								{contact.fullName}
								{#if contact.hasNotes}<NotesMark />{/if}
							</span>
							{#if 0 < badges.length}
								<span class="contact__badges">
									{#each badges as { text, tone }, i (i)}
										<Badge {tone}>{text}</Badge>
									{/each}
									{#if 0 < more}
										<span class="meta">+{more}</span>
									{/if}
								</span>
							{/if}
						</a>
						{#if contact.phone || contact.whatsapp}
							<div class="contact__reach">
								<ReachLines phone={contact.phone} whatsapp={contact.whatsapp} />
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			<div class="note">
				<p>{countLabel}</p>
				{#if data.hasRestoredFilters}<SavedFilters />{/if}
			</div>
			<div class="pages">
				<Pagination current={filters.page} count={data.pageCount} href={pageHref} />
			</div>
		{/if}
	{/if}
</Screen>

<style>
	.banned {
		font-weight: var(--weight-bold);
	}

	p {
		margin: 0;
	}

	.saved {
		margin-bottom: var(--space-5);
	}

	.empty {
		display: grid;
		place-content: center;
		height: 100%;
		text-align: center;
	}

	.none {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		padding-top: var(--space-14);
		text-align: center;
	}

	.contacts {
		padding: 0;
		margin: 0;
		list-style: none;
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.contact {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		min-height: 64px;
		border-bottom: var(--border-w) solid var(--border-default);
	}

	.contact__open {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-2);
		align-self: stretch;
		justify-content: center;
		min-width: 0;
		padding: var(--space-4) 0;
		color: inherit;
		text-decoration: none;
	}

	.contact__name {
		overflow: hidden;
		text-overflow: ellipsis;
		font: var(--weight-semibold) var(--text-base) / 1.3 var(--font-sans);
		white-space: nowrap;
	}

	.contact__badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
	}

	.contact__reach {
		flex: none;
		padding: var(--space-4) var(--space-6);
	}

	.contact__reach :global(.reach-lines__value) {
		font: var(--weight-semibold) var(--text-base) / 1.2 var(--font-sans);
		font-variant-numeric: tabular-nums;
		color: var(--text-body);
		white-space: nowrap;
	}

	.pages {
		margin-top: var(--space-8);
	}

	.note {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
		margin-top: var(--space-6);
	}
</style>
