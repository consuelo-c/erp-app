<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { formatListCount } from '#lib/format.ts';
	import { withVolver } from '#lib/navigation.ts';
	import Field from '#lib/components/Field.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import PillLink from '#lib/components/PillLink.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatInstantTime, formatLongDay, formatPeriod, getInstantDate } from '#lib/datetime.ts';
	import { EVENT_ACTION_LABELS, EVENT_ENTITY_TYPE_LABELS } from '#lib/labels.ts';
	import AuditDetails from './AuditDetails.svelte';
	import type { AuditEvent } from '#lib/server/services/reports.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);

	const COLUMNS: ListingColumn[] = [
		{ key: 'date', label: 'Fecha', main: true },
		{ key: 'user', label: 'Usuario' },
		{ key: 'action', label: 'Acción' },
		{ key: 'entity', label: 'Registro' }
	];

	const isFiltered = $derived(
		undefined !== filters.from ||
			undefined !== filters.to ||
			undefined !== filters.username ||
			undefined !== filters.entityType ||
			undefined !== filters.action
	);
	const isEmpty = $derived(!isFiltered && 0 === data.events.length);

	const countLabel = $derived(
		formatListCount(data.total, ['registro', 'registros'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);
	const period = $derived(describePeriod(filters.from, filters.to));
	const registroOptions = Object.entries(EVENT_ENTITY_TYPE_LABELS).filter(
		([type]) => 'INVENTORY_COUNT' !== type
	);
	const clearHref = `${resolve('/(app)/reportes/auditoria')}?limpiar`;

	function describePeriod(from: string | undefined, to: string | undefined): string | undefined {
		if (from && to) {
			if (from !== to) {
				return formatPeriod(from, to);
			}
			return from === data.today ? 'Hoy' : formatLongDay(from);
		}
		if (from) {
			return `Desde ${formatLongDay(from)}`;
		}
		return to && `Hasta ${formatLongDay(to)}`;
	}

	function entityLabel(type: string): string {
		return EVENT_ENTITY_TYPE_LABELS[type as keyof typeof EVENT_ENTITY_TYPE_LABELS] ?? type;
	}

	function actionLabel(action: string): string {
		return EVENT_ACTION_LABELS[action as keyof typeof EVENT_ACTION_LABELS] ?? action;
	}

	function formatWhen(createdAt: number): string {
		return `${formatLongDay(getInstantDate(createdAt))} · ${formatInstantTime(createdAt)}`;
	}
</script>

<svelte:head>
	<title>Auditoría · Banquetes Consuelo C</title>
</svelte:head>

{#snippet fields()}
	<Field label="Usuario" id="search-usuario">
		<Select id="search-usuario" name="usuario" value={filters.username ?? ''}>
			<option value="">Todos</option>
			{#each data.usernames as username (username)}
				<option value={username}>{username}</option>
			{/each}
		</Select>
	</Field>
	<Field label="Registro" id="search-registro">
		<Select id="search-registro" name="registro" value={filters.entityType ?? ''}>
			<option value="">Todos</option>
			{#each registroOptions as [type, label] (type)}
				<option value={type}>{label}</option>
			{/each}
		</Select>
	</Field>
	<Field label="Acción" id="search-accion">
		<Select id="search-accion" name="accion" value={filters.action ?? ''}>
			<option value="">Todas</option>
			{#each Object.entries(EVENT_ACTION_LABELS) as [action, label] (action)}
				<option value={action}>{label}</option>
			{/each}
		</Select>
	</Field>
{/snippet}

{#snippet viewLink(event: AuditEvent)}
	{#if event.link}
		<PillLink href={withVolver(event.link.href, page.url)}>
			{event.link.label === event.username ? 'Ver registro' : event.link.label}
		</PillLink>
	{:else}
		<span class="meta">sin página</span>
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Auditoría" />
	{/snippet}

	{#if isEmpty}
		<div class="none">
			<p>Aún no hay registros.</p>
		</div>
	{:else}
		<ListSearchForm
			fieldNames={['usuario', 'registro', 'accion']}
			{clearHref}
			dates={{ from: filters.from, to: filters.to }}
			{fields}
		/>

		{#if 0 === data.events.length}
			<div class="none">
				<p class="meta">Ningún registro coincide con estos filtros.</p>
			</div>
		{:else}
			{#each data.events as event (event.id)}
				<ListingCard>
					{formatWhen(event.createdAt)}
					{#snippet secondary()}
						<div>{event.username}</div>
						<div>{actionLabel(event.action)} · {entityLabel(event.entityType)}</div>
					{/snippet}
					{#snippet action()}{@render viewLink(event)}{/snippet}
					{#snippet details()}<AuditDetails {event} />{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.events}
				rowKey={(event) => event.id}
				active={{ column: 'date', direction: 'desc' }}
				actionsLabel="Ver registro"
			>
				{#snippet cell(event, column)}
					{#if 'date' === column.key}
						{formatWhen(event.createdAt)}
					{:else if 'user' === column.key}
						{event.username}
					{:else if 'action' === column.key}
						{actionLabel(event.action)}
					{:else}
						<b>{entityLabel(event.entityType)}</b>
					{/if}
				{/snippet}
				{#snippet actions(event)}{@render viewLink(event)}{/snippet}
				{#snippet panel(event)}<AuditDetails {event} />{/snippet}
			</ListingTable>
			<ListCount>{[period, countLabel].filter(Boolean).join(' · ')}</ListCount>
			<Pagination current={filters.page} count={data.pageCount} />
		{/if}
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.none {
		display: flex;
		flex-direction: column;
		gap: var(--space-7);
		align-items: center;
		padding: var(--space-14) 0 var(--space-12);
		text-align: center;
	}
</style>
