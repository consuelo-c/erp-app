<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge, { ORDER_STATUS_TONES } from '$lib/components/Badge.svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import {
		addDays,
		formatClockTime,
		formatInstantTime,
		formatLongDay,
		formatShortDay
	} from '$lib/datetime';
	import { filterDispatchRows, type DispatchFilters } from '$lib/dispatch';
	import { DELIVERY_METHOD_LABELS, ORDER_STATUS_LABELS, RETURN_METHOD_LABELS } from '$lib/labels';
	import { loadDispatchFilters, saveDispatchFilters } from '$lib/offline';
	import type { DispatchRow } from '$lib/server/services/dispatch';
	import { formatNameAndReach } from '$lib/whatsapp';
	import type { PageProps } from './$types';
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import PrototypeSwitcher from '$lib/components/PrototypeSwitcher.svelte';

	// One day's deliveries and pickups, mixed by time, whoever moves them: today's late ones first,
	// any other day picked above. A row only opens its operational detail: the status changes there.
	let { data }: PageProps = $props();

	const day = $derived(data.day);
	const isToday = $derived(day.date === day.today);
	const DIRECTION_LABELS = { delivery: '↓ Entrega', pickup: '↑ Recogida' };
	// Offline only today's copy exists: no other day to move to.
	const isOffline = $derived(null !== data.capturedAt);

	// Rendered in the browser only, so the phone's saved chips are there from the first paint.
	let filters = $state<DispatchFilters>(loadDispatchFilters());
	const oldRows = $derived(filterDispatchRows(day.rows, filters));

	// PROTOTYPE (#795), throwaway: five independent chips, in memory only. OR within a group, AND
	// across; a group with none or all ticked doesn't narrow.
	const VARIANTS = {
		['A']: 'Chips pequeños',
		['B']: 'Barra segmentada',
		['C']: 'Mosaico con iconos'
	};
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	type Toggle = 'DELIVERIES' | 'PICKUPS' | 'COMPANY' | 'CARRIER' | 'CLIENT';
	const DIRECTION_TOGGLES: Toggle[] = ['DELIVERIES', 'PICKUPS'];
	const MOVER_TOGGLES: Toggle[] = ['COMPANY', 'CARRIER', 'CLIENT'];
	const SHORT: Record<Toggle, string> = {
		DELIVERIES: 'Entrega',
		PICKUPS: 'Recogida',
		COMPANY: 'Empresa',
		CARRIER: 'Transp.',
		CLIENT: 'Cliente'
	};
	const ARROW: Partial<Record<Toggle, string>> = { DELIVERIES: '↓', PICKUPS: '↑' };
	const TILE_ICON: Record<Toggle, 'home' | 'truck' | 'users'> = {
		DELIVERIES: 'home',
		PICKUPS: 'home',
		COMPANY: 'home',
		CARRIER: 'truck',
		CLIENT: 'users'
	};
	let ticked = $state<Toggle[]>([]);
	function toggle(key: Toggle) {
		ticked = ticked.includes(key) ? ticked.filter((other) => other !== key) : [...ticked, key];
	}
	function moverOf(row: DispatchRow): Toggle {
		if ('COMPANY_DELIVERY' === row.method || 'COMPANY_PICKUP' === row.method) {
			return 'COMPANY';
		}
		if ('EXTERNAL_CARRIER' === row.method) {
			return 'CARRIER';
		}
		return 'CLIENT';
	}
	function passes(group: Toggle[], value: Toggle): boolean {
		const on = group.filter((other) => ticked.includes(other));
		return 0 === on.length || on.length === group.length || on.includes(value);
	}
	const rows = $derived(
		day.rows.filter(
			(row) =>
				passes(DIRECTION_TOGGLES, 'delivery' === row.direction ? 'DELIVERIES' : 'PICKUPS') &&
				passes(MOVER_TOGGLES, moverOf(row))
		)
	);
	const summary = $derived.by(() => {
		const direction = DIRECTION_TOGGLES.filter((other) => ticked.includes(other));
		const mover = MOVER_TOGGLES.filter((other) => ticked.includes(other));
		const directionWords: Record<string, string> = { DELIVERIES: 'Entregas', PICKUPS: 'Recogidas' };
		const what = 1 === direction.length ? directionWords[direction[0]] : 'Entregas y recogidas';
		const by: Record<string, string> = {
			COMPANY: 'la empresa',
			CARRIER: 'transportador',
			CLIENT: 'el cliente'
		};
		const who =
			0 === mover.length || 3 === mover.length
				? ''
				: ` de ${mover.map((other) => by[other]).join(' o ')}`;
		return `${what}${who}`;
	});
	void oldRows;
	void choose;

	function choose(chosen: Partial<DispatchFilters>) {
		filters = { ...filters, ...chosen };
		saveDispatchFilters(filters);
	}

	// The row remembers its day, so the detail's «Atrás» comes back to it. Today has no `?fecha=`.
	function rowHref(row: DispatchRow): string {
		const href = resolve('/(app)/despachos/[id]', { id: String(row.id) });
		return isToday ? href : `${href}?${new URLSearchParams({ fecha: day.date })}`;
	}

	function methodLabel(row: DispatchRow): string {
		return 'delivery' === row.direction
			? DELIVERY_METHOD_LABELS[row.method]
			: RETURN_METHOD_LABELS[row.method];
	}

	function isCompanyTrip(row: DispatchRow): boolean {
		return 'COMPANY_DELIVERY' === row.method || 'COMPANY_PICKUP' === row.method;
	}

	function when(row: DispatchRow): string {
		const time = null === row.time ? null : formatClockTime(row.time);
		if (row.isLate) {
			return `Atrasado · ${formatShortDay(row.date)}${null === time ? '' : `, ${time}`}`;
		}
		return time ?? 'Sin hora';
	}

	// The picked day opens at once: the form is only how the browser builds `?fecha=`.
	function pick(event: Event & { currentTarget: HTMLInputElement }) {
		event.currentTarget.form?.requestSubmit();
	}
</script>

<svelte:head>
	<title>Despachos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Despachos" />
	{/snippet}

	<!-- No signal: today's copy from the phone, as it was when it was saved. -->
	{#if null !== data.capturedAt}
		<div class="offline">
			<Notice tone="warning">
				Sin señal · Datos de las {formatInstantTime(data.capturedAt)}. Para marcar un pedido hace
				falta señal.
			</Notice>
		</div>
	{/if}

	<div class="day">
		<div class="day__nav">
			{@render dayArrow('‹', 'Día anterior', addDays(day.date, -1))}
			<p class="meta">
				{isToday ? `Hoy · ${formatLongDay(day.today)}` : formatLongDay(day.date)}
			</p>
			{@render dayArrow('›', 'Día siguiente', addDays(day.date, 1))}
		</div>
		{#if !isToday}
			<a
				class="day__today"
				href="{resolve('/despachos')}?{new URLSearchParams({ fecha: day.today })}">Volver a hoy</a
			>
		{/if}
		<form class="day__picker" method="get">
			<Input
				type="date"
				name="fecha"
				value={day.date}
				aria-label="Día"
				disabled={isOffline}
				onchange={pick}
			/>
		</form>
	</div>

	{#if 'A' === variant}
		<div class="pa" role="group" aria-label="Filtros">
			{#each DIRECTION_TOGGLES as key (key)}
				<Chip label={SHORT[key]} checked={ticked.includes(key)} onchange={() => toggle(key)} />
			{/each}
			<span class="pa__divider" aria-hidden="true"></span>
			{#each MOVER_TOGGLES as key (key)}
				<Chip label={SHORT[key]} checked={ticked.includes(key)} onchange={() => toggle(key)} />
			{/each}
		</div>
	{:else if 'B' === variant}
		<div class="pb">
			<div class="pb__bar">
				{#each [DIRECTION_TOGGLES, MOVER_TOGGLES] as group, index (index)}
					<div class={['pb__group', `pb__group--${index}`]} role="group">
						{#each group as key (key)}
							<label class={['pb__cell', ticked.includes(key) && 'pb__cell--on']}>
								<input
									type="checkbox"
									checked={ticked.includes(key)}
									onchange={() => toggle(key)}
								/>
								{ARROW[key] ?? ''}{ARROW[key] ? ' ' : ''}{SHORT[key]}
							</label>
						{/each}
					</div>
				{/each}
			</div>
			<p class="pb__summary">
				{summary} · {rows.length} de {day.rows.length}
				{#if 0 < ticked.length}
					· <button type="button" class="pb__clear" onclick={() => (ticked = [])}
						>Quitar filtros</button
					>
				{/if}
			</p>
		</div>
	{:else}
		<div class="pc">
			{#each [DIRECTION_TOGGLES, MOVER_TOGGLES] as group, index (index)}
				<div class={['pc__group', `pc__group--${index}`]} role="group">
					{#each group as key (key)}
						<label class={['pc__tile', ticked.includes(key) && 'pc__tile--on']}>
							<input type="checkbox" checked={ticked.includes(key)} onchange={() => toggle(key)} />
							{#if ARROW[key]}
								<span class="pc__glyph">{ARROW[key]}</span>
							{:else}
								<Icon name={TILE_ICON[key]} />
							{/if}
							<span class="pc__label">{SHORT[key]}</span>
							{#if ticked.includes(key)}<span class="pc__check"><Icon name="check" /></span>{/if}
						</label>
					{/each}
				</div>
			{/each}
		</div>
		{#if 0 < ticked.length}
			<p class="pc__count">Mostrando {rows.length} de {day.rows.length} despachos</p>
		{/if}
	{/if}

	{#each rows as row (`${row.direction}-${row.id}`)}
		<Card href={rowHref(row)} modified={row.modifiedAfterStaging}>
			{#snippet head()}
				<b class="row__id">#{row.id}</b>
				<span class="badges">
					<Badge tone={ORDER_STATUS_TONES[row.status]}>{ORDER_STATUS_LABELS[row.status]}</Badge>
					{#if row.hasIncident}
						<Badge tone="error">Con novedad</Badge>
					{/if}
				</span>
			{/snippet}
			<p
				class={[
					'row__when',
					row.isLate && 'row__when--late',
					!row.isLate && null === row.time && 'row__when--none'
				]}
			>
				{DIRECTION_LABELS[row.direction]} · {when(row)}
			</p>
			<p class="row__client">{row.clientName}</p>
			<p class="row__method">{methodLabel(row)}</p>
			<!-- A client's trip happens at the warehouse: nothing more to say. -->
			{#if isCompanyTrip(row)}
				<p class="row__address">{row.address1}</p>
				{#if row.address2}<p class="meta">{row.address2}</p>{/if}
			{:else if row.carrier}
				<!-- Text, not a link: the whole row is one. The detail has the links. -->
				<p class="meta row__carrier">
					{formatNameAndReach(row.carrier.name, row.carrier.phone, row.carrier.whatsapp)}
				</p>
			{/if}
			{#each row.extensionIds as extensionId (extensionId)}
				<p class="row__extension">Sigue en el pedido #{extensionId}</p>
			{/each}
		</Card>
	{:else}
		<p class="empty">
			{#if 0 === day.rows.length}
				{isToday ? 'Hoy' : 'Este día'} no hay entregas ni recogidas.
			{:else}
				Ningún despacho de este día coincide con los filtros.
				{#if 'B' !== variant}
					<br /><button type="button" class="pb__clear" onclick={() => (ticked = [])}
						>Quitar filtros</button
					>
				{/if}
			{/if}
		</p>
	{/each}
</Screen>

<PrototypeSwitcher variants={VARIANTS} />

<!-- A day away; with no signal it shows but doesn't go anywhere. -->
{#snippet dayArrow(glyph: string, label: string, date: string)}
	{#if isOffline}
		<span class="day__arrow" aria-label={label} aria-disabled="true">{glyph}</span>
	{:else}
		<a
			class="day__arrow"
			href="{resolve('/despachos')}?{new URLSearchParams({ fecha: date })}"
			aria-label={label}>{glyph}</a
		>
	{/if}
{/snippet}

<style>
	/* PROTOTYPE (#795) variants */
	.pa {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		margin-bottom: var(--space-7);
	}

	.pa :global(.chip) {
		flex: 1 1 auto;
		justify-content: center;
		min-height: var(--tap-min);
		padding: 0 var(--space-3);
		font-size: var(--text-xs);
	}

	.pa__divider {
		flex: none;
		align-self: stretch;
		width: var(--border-w-hair);
		margin: var(--space-3) var(--space-1);
		background: var(--border-default);
	}

	.pb {
		margin-bottom: var(--space-7);
	}

	.pb__bar {
		display: flex;
		gap: var(--space-4);
	}

	.pb__group {
		display: flex;
		overflow: hidden;
		border: var(--border-w) solid var(--neutral-800);
		border-radius: var(--radius-md);
	}

	.pb__group--0 {
		flex: 2;
	}

	.pb__group--1 {
		flex: 3;
	}

	.pb__cell {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		min-height: var(--tap-min);
		font-size: var(--text-xs);
		font-weight: var(--weight-semibold);
		white-space: nowrap;
		cursor: pointer;
		background: var(--surface-card);
	}

	.pb__cell + .pb__cell {
		border-left: var(--border-w-hair) solid var(--neutral-800);
	}

	.pb__cell--on {
		color: var(--neutral-0);
		background: var(--neutral-800);
	}

	.pb__cell input,
	.pc__tile input {
		position: absolute;
		pointer-events: none;
		opacity: 0;
	}

	.pb__summary {
		margin-top: var(--space-4);
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	.pb__clear {
		padding: 0;
		font: inherit;
		font-weight: var(--weight-semibold);
		color: var(--text-body);
		text-decoration: underline;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.pc {
		display: flex;
		gap: var(--space-6);
		margin-bottom: var(--space-7);
	}

	.pc__group {
		display: grid;
		grid-auto-columns: 1fr;
		grid-auto-flow: column;
		gap: var(--space-2);
	}

	.pc__group--0 {
		flex: 2;
	}

	.pc__group--1 {
		flex: 3;
	}

	.pc__tile {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		align-items: center;
		justify-content: center;
		min-height: 56px;
		font-size: var(--text-xs);
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-md);
	}

	.pc__tile--on {
		font-weight: var(--weight-semibold);
		border: var(--border-w-strong) solid var(--neutral-800);
	}

	.pc__glyph {
		font-size: var(--text-xl);
		line-height: 1;
	}

	.pc__check {
		position: absolute;
		top: -6px;
		right: -6px;
		display: flex;
		width: 16px;
		height: 16px;
		color: var(--neutral-0);
		background: var(--neutral-800);
		border-radius: var(--radius-round);
	}

	.pc__check :global(svg) {
		width: 16px;
		height: 16px;
	}

	.pc__count {
		margin-bottom: var(--space-7);
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	p {
		margin: 0;
	}

	.offline {
		margin-bottom: var(--space-7);
	}

	.day {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4) var(--space-6);
		align-items: center;
		margin-bottom: var(--space-7);
	}

	.day__nav {
		display: flex;
		align-items: center;
	}

	/* The driver's 48px hit area around a text glyph. */
	.day__arrow {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--tap-min);
		min-height: var(--tap-min);
		font-size: var(--text-2xl);
		color: var(--text-body);
		text-decoration: none;
	}

	.day__arrow[aria-disabled='true'] {
		color: var(--text-disabled);
	}

	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		margin-bottom: var(--space-7);
	}

	.filters :global(.chip) {
		min-height: var(--tap-min);
	}

	.day__today {
		font-weight: var(--weight-semibold);
	}

	.day__picker {
		width: 11rem;
		margin-left: auto;
	}

	.empty {
		padding: 72px 0 var(--space-10);
		font-size: var(--text-base);
		text-align: center;
	}

	.badges {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	.row__id,
	.row__when,
	.row__client,
	.row__method,
	.row__address {
		font-size: var(--text-base);
	}

	.row__when {
		font-weight: var(--weight-bold);
	}

	.row__when--late {
		color: var(--warning-fg);
	}

	.row__when--none {
		font-weight: var(--weight-semibold);
		color: var(--text-secondary);
	}

	.row__client {
		margin-top: var(--space-1);
	}

	.row__method {
		margin-top: var(--space-4);
	}

	.row__carrier {
		color: var(--text-body);
	}

	.row__extension {
		margin-top: var(--space-4);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
	}
</style>
