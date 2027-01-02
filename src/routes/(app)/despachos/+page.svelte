<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import Card from '#lib/components/Card.svelte';
	import MoneyLines from '#lib/components/MoneyLines.svelte';
	import LabelledNotesMark from '#lib/components/LabelledNotesMark.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { readTripTime } from '#lib/franja.ts';
	import { addDays, formatInstantTime, formatLongDay, formatShortDay } from '#lib/datetime.ts';
	import {
		ALL_DISPATCH_FILTERS,
		DIRECTION_FILTERS,
		filterDispatchRows,
		isEveryTileTicked,
		MOVER_FILTERS,
		type DirectionFilter,
		type DispatchFilters,
		type MoverFilter
	} from '#lib/dispatch.ts';
	import {
		DELIVERY_METHOD_LABELS,
		DIRECTION_FILTER_LABELS,
		MOVER_FILTER_LABELS,
		ORDER_STATUS_LABELS,
		RETURN_METHOD_LABELS
	} from '#lib/labels.ts';
	import { loadDispatchFilters, saveDispatchFilters } from '#lib/offline.ts';
	import type { DispatchRow } from '#lib/server/services/dispatch.ts';
	import IconButton from '#lib/components/IconButton.svelte';
	import { telHref } from '#lib/phone.ts';
	import { formatNameAndReach, singleReach } from '#lib/whatsapp.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const day = $derived(data.day);
	const isToday = $derived(day.date === day.today);
	const DIRECTION_LABELS = { delivery: '↑ Entrega', pickup: '↓ Recogida' };
	const isOffline = $derived(null !== data.capturedAt);

	const DIRECTION_FILTER_ARROWS: Record<DirectionFilter, string> = {
		DELIVERIES: '↑',
		PICKUPS: '↓'
	};
	const MOVER_ICONS = { COMPANY: 'home', CARRIER: 'truck', CLIENT: 'users' } as const;

	let filters = $state<DispatchFilters>(loadDispatchFilters());
	const rows = $derived(filterDispatchRows(day.rows, filters));
	const isFiltered = $derived(!isEveryTileTicked(filters));

	function remember(chosen: DispatchFilters) {
		filters = chosen;
		saveDispatchFilters(filters);
	}

	function toggled<Tile>(tiles: Tile[], tile: Tile): Tile[] {
		return tiles.includes(tile) ? tiles.filter((other) => other !== tile) : [...tiles, tile];
	}

	function toggleDirection(direction: DirectionFilter) {
		remember({ ...filters, directions: toggled(filters.directions, direction) });
	}

	function toggleMover(mover: MoverFilter) {
		remember({ ...filters, movers: toggled(filters.movers, mover) });
	}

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

	function isFranja(row: DispatchRow): boolean {
		return readTripTime({ time: row.time, driver_set: row.driverSet }).isFranja;
	}

	function when(row: DispatchRow): string {
		const time =
			null === row.time ? null : readTripTime({ time: row.time, driver_set: row.driverSet }).text;
		if (row.isLate) {
			return `${formatShortDay(row.date)}${null === time ? '' : `, ${time}`}`;
		}
		return time ?? 'Sin hora';
	}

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

	{#if null !== data.capturedAt}
		<div class="offline">
			<Notice tone="warning">
				Sin señal · Datos de las {formatInstantTime(data.capturedAt)}. Las acciones de cada pedido
				necesitan señal.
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
				class="link"
				href="{resolve('/(app)/despachos')}?{new URLSearchParams({ fecha: day.today })}"
			>
				Volver a hoy
			</a>
		{/if}
		<form class="day__picker" method="get" novalidate>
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

	<div class="filters">
		<div class="filters__group filters__group--direction" role="group" aria-label="Dirección">
			{#each DIRECTION_FILTERS as direction (direction)}
				{@const isTicked = filters.directions.includes(direction)}
				<label class={['tile', isTicked && 'tile--ticked']}>
					<input type="checkbox" checked={isTicked} onchange={() => toggleDirection(direction)} />
					<span class="tile__glyph" aria-hidden="true">{DIRECTION_FILTER_ARROWS[direction]}</span>
					{DIRECTION_FILTER_LABELS[direction]}
					{#if isTicked}<span class="tile__check"><Icon name="check" /></span>{/if}
				</label>
			{/each}
		</div>
		<div class="filters__group filters__group--mover" role="group" aria-label="Quién transporta">
			{#each MOVER_FILTERS as mover (mover)}
				{@const isTicked = filters.movers.includes(mover)}
				<label class={['tile', isTicked && 'tile--ticked']}>
					<input type="checkbox" checked={isTicked} onchange={() => toggleMover(mover)} />
					<Icon name={MOVER_ICONS[mover]} />
					{MOVER_FILTER_LABELS[mover]}
					{#if isTicked}<span class="tile__check"><Icon name="check" /></span>{/if}
				</label>
			{/each}
		</div>
	</div>
	{#if isFiltered}
		<p class="count">Mostrando {rows.length} de {day.rows.length} despachos</p>
	{/if}

	{#each rows as row (`${row.direction}-${row.id}`)}
		{@const reach = singleReach(row.clientPhone, row.clientWhatsapp)}
		<div class="trip">
			<Card href={rowHref(row)} modified={row.modifiedAfterStaging}>
				{#snippet head()}
					<b class="row__id">#{row.id}</b>
					<span class="badges">
						<Badge tone={ORDER_STATUS_TONES[row.status]}>{ORDER_STATUS_LABELS[row.status]}</Badge>
						{#if row.isLate}<Badge tone="error">Atrasado</Badge>{/if}
						{#if row.hasIncident}
							<Badge tone="error">Con novedad</Badge>
						{/if}
						{#if row.hasNotes}<LabelledNotesMark />{/if}
					</span>
				{/snippet}
				<p
					class={[
						'row__when',
						`row__when--${row.direction}`,
						null === row.time && !row.isLate && 'row__when--none',
						isFranja(row) && 'row__when--franja'
					]}
				>
					{DIRECTION_LABELS[row.direction]} · {when(row)}
				</p>
				<p class="row__client">{row.clientName}</p>
				<p class="row__method">{methodLabel(row)}</p>
				{#if isCompanyTrip(row)}
					<p class="row__address">{row.address1}</p>
					{#if row.address2}<p class="meta">{row.address2}</p>{/if}
				{:else if row.carrier}
					<p class="meta row__carrier">
						{formatNameAndReach(row.carrier.name, row.carrier.phone, row.carrier.whatsapp)}
					</p>
				{/if}
				<MoneyLines order={row} direction={row.direction} />
				{#each row.extensionIds as extensionId (extensionId)}
					<p class="row__extension">Sigue en el pedido #{extensionId}</p>
				{/each}
				{#if reach}<div class="trip__spacer"></div>{/if}
			</Card>
			{#if reach}
				<div class="trip__reach">
					{#if row.clientPhone}
						<IconButton
							icon="phone"
							label="Llamar a {row.clientName}"
							href={telHref(row.clientPhone)}
						/>
					{/if}
					<IconButton
						icon="whatsapp"
						label="WhatsApp a {row.clientName}"
						href={reach.href}
						target="_blank"
						rel="noopener"
					/>
				</div>
			{/if}
		</div>
	{:else}
		<p class="empty">
			{#if 0 === day.rows.length}
				{isToday ? 'Hoy' : 'Este día'} no hay entregas ni recogidas.
			{:else}
				Ningún despacho de este día coincide con los filtros.
				<br /><button
					type="button"
					class="empty__reset"
					onclick={() => remember(ALL_DISPATCH_FILTERS)}
				>
					Mostrar todos
				</button>
			{/if}
		</p>
	{/each}
</Screen>

{#snippet dayArrow(glyph: string, label: string, date: string)}
	{#if isOffline}
		<span class="day__arrow" aria-label={label} aria-disabled="true">{glyph}</span>
	{:else}
		<a
			class="day__arrow"
			href="{resolve('/(app)/despachos')}?{new URLSearchParams({ fecha: date })}"
			aria-label={label}
		>
			{glyph}
		</a>
	{/if}
{/snippet}

<style>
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

	.day__arrow {
		box-sizing: border-box;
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
		color: var(--disabled-fg);
		text-decoration: line-through;
		background: var(--disabled-bg);
		border: var(--border-w-hair) dashed var(--disabled-border);
	}

	.filters {
		display: flex;
		gap: var(--space-6);
		margin-bottom: var(--space-7);
	}

	.filters__group {
		display: grid;
		grid-auto-columns: 1fr;
		grid-auto-flow: column;
		gap: var(--space-2);
		min-width: 0;
	}

	.filters__group--direction {
		flex: 2;
	}

	.filters__group--mover {
		flex: 3;
	}

	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		align-items: center;
		justify-content: center;
		min-height: 56px;
		font-size: var(--text-label);
		white-space: nowrap;
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-md);
	}

	.tile--ticked {
		font-weight: var(--weight-semibold);
	}

	.tile input {
		position: absolute;
		pointer-events: none;
		opacity: 0;
	}

	.tile:focus-within {
		outline: var(--border-w-strong) solid var(--border-strong);
		outline-offset: 2px;
	}

	.tile__glyph {
		font-size: var(--text-xl);
		line-height: 1;
	}

	.tile__check {
		position: absolute;
		top: -6px;
		right: -6px;
		display: flex;
		width: 16px;
		height: 16px;
		color: var(--surface-card);
		background: var(--border-strong);
		border-radius: var(--radius-round);
	}

	.tile__check :global(svg) {
		width: 16px;
		height: 16px;
	}

	.count {
		margin: calc(-1 * var(--space-4)) 0 var(--space-7);
		font-size: var(--text-sm);
		color: var(--text-secondary);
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

	.empty__reset {
		min-height: var(--tap-min);
		padding: 0;
		font: inherit;
		font-weight: var(--weight-semibold);
		color: var(--text-body);
		text-decoration: underline;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.day__nav .meta {
		display: flex;
		align-items: center;
		min-height: var(--tap-min);
	}

	.day > .link {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap-min);
	}

	.trip {
		position: relative;
	}

	.trip__spacer {
		height: calc(var(--tap-min) + var(--space-4));
	}

	.trip__reach {
		position: absolute;
		right: calc(var(--space-8) + 1px);
		bottom: calc(var(--space-5) + var(--space-5));
		display: flex;
		gap: var(--space-12);
	}

	.trip__reach :global(.icon-btn) {
		min-width: var(--tap-min);
		min-height: var(--tap-min);
	}

	.trip :global(.card-link)::after {
		right: var(--space-8);
	}

	.trip :global(.card__head) {
		margin-right: calc(var(--space-8) - var(--space-14));
	}

	.badges {
		display: flex;
		flex: 0 1 auto;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
		justify-content: flex-end;
		min-width: 0;
	}

	.row__id {
		flex: none;
		white-space: nowrap;
	}

	.row__id,
	.row__when,
	.row__client,
	.row__method,
	.row__address {
		font-size: var(--text-row);
		overflow-wrap: anywhere;
	}

	.row__when {
		font-weight: var(--weight-bold);
	}

	.row__when--delivery {
		color: var(--message-info-fg);
	}

	.row__when--pickup {
		color: var(--status-out-delivery-fg);
	}

	.row__when--franja {
		width: fit-content;
		padding-inline: var(--space-2);
		border-radius: var(--radius-sm);
	}

	.row__when--franja.row__when--delivery {
		background: var(--message-info-bg);
	}

	.row__when--franja.row__when--pickup {
		background: var(--status-out-delivery-bg);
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
		font-size: var(--text-row-secondary);
		font-weight: var(--weight-semibold);
	}
</style>
