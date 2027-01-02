<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { formatPhone, telHref } from '#lib/phone.ts';
	import { formatWhatsapp, whatsappUsernameHref } from '#lib/whatsapp.ts';
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatListCount } from '#lib/format.ts';
	import { BANNED, contactBadges, EMPLOYEE_FILTER } from '#lib/contact-labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const COLUMNS: ListingColumn[] = [
		{ key: 'name', label: 'Nombre', sort: 'name', main: true },
		{ key: 'badges', label: 'Etiquetas', badges: true },
		{ key: 'phone', label: 'Teléfono', sort: 'phone' }
	];

	const openHref = (id: number) => resolve('/(app)/contactos/[id]', { id: String(id) });
	const whatsappHref = (contact: { phone: string | null; whatsapp: string | null }) =>
		contact.whatsapp ? whatsappUsernameHref(contact.whatsapp) : `https://wa.me/${contact.phone}`;

	const filters = $derived(data.filters);
	const sort = $derived(
		undefined === filters.sort
			? { column: 'name', direction: 'asc' as const }
			: { column: filters.sort, direction: filters.direction ?? ('asc' as const) }
	);
	const isFiltered = $derived('' !== filters.search || undefined !== filters.label);
	const isEmpty = $derived(!isFiltered && 0 === data.contacts.length);

	const filterOptions = $derived([{ key: EMPLOYEE_FILTER, name: 'Empleado' }, ...data.labels]);
	const countLabel = $derived(
		formatListCount(data.total, ['contacto', 'contactos'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);
</script>

<svelte:head>
	<title>Contactos · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badgeList(contact: (typeof data.contacts)[number])}
	{@const { badges, more } = contactBadges(contact, data.labels)}
	{#each badges as { text, tone }, i (i)}
		<Badge {tone}>{text}</Badge>
	{/each}
	{#if 0 < more}<span class="meta">+{more}</span>{/if}
{/snippet}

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
			<p class="meta">Aún no hay contactos.</p>
		</div>
	{:else}
		<ListSearchForm
			fieldNames={['etiqueta']}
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
				<p class="meta">Ningún contacto coincide con estos filtros.</p>
			</div>
		{:else}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- tel: and wa.me links are external -->
			{#each data.contacts as contact (contact.id)}
				<ListingCard href={openHref(contact.id)}>
					{#snippet badges()}{@render badgeList(contact)}{/snippet}
					{contact.fullName}
					{#if contact.hasNotes}<NotesMark />{/if}
					{#snippet secondary()}
						{#if contact.phone}
							<a class="call" href={telHref(contact.phone)}>
								<Icon name="phone" />{formatPhone(contact.phone)}
							</a>
						{/if}
						{#if contact.whatsapp}<div>{formatWhatsapp(contact.whatsapp)}</div>{/if}
					{/snippet}
					{#snippet action()}
						{#if contact.phone || contact.whatsapp}
							<a
								class="wa-btn"
								href={whatsappHref(contact)}
								target="_blank"
								rel="noopener"
								aria-label="Escribir por WhatsApp a {contact.fullName}"
							>
								<Icon name="whatsapp" />
							</a>
						{/if}
					{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.contacts}
				rowKey={(contact) => contact.id}
				active={sort}
				href={(contact) => openHref(contact.id)}
				actionsLabel="Contactar"
			>
				{#snippet cell(contact, column)}
					{#if 'name' === column.key}
						{contact.fullName}
						{#if contact.hasNotes}<NotesMark />{/if}
					{:else}
						{formatPhone(contact.phone)}
					{/if}
				{/snippet}
				{#snippet badges(contact)}{@render badgeList(contact)}{/snippet}
				{#snippet actions(contact)}
					{#if contact.phone}
						<a class="pill" href={telHref(contact.phone)}><Icon name="phone" />Llamar</a>
					{/if}
					{#if contact.phone || contact.whatsapp}
						<a class="pill" href={whatsappHref(contact)} target="_blank" rel="noopener">
							<Icon name="whatsapp" />WhatsApp
						</a>
					{/if}
				{/snippet}
			</ListingTable>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			<ListCount>{countLabel}</ListCount>
			<Pagination current={filters.page} count={data.pageCount} />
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

	.call {
		position: relative;
		z-index: 1;
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		align-self: flex-start;
		min-height: 48px;
		color: inherit;
	}

	.wa-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		color: var(--message-success-fg);
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-round);
	}

	.pill {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		padding: var(--space-2) var(--space-5);
		font-size: var(--text-row-secondary);
		color: var(--text-body);
		text-decoration: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-strong);
		border-radius: var(--radius-pill);
	}
</style>
