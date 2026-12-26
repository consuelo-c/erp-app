<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import Card from '#lib/components/Card.svelte';
	import MoneyLines from '#lib/components/MoneyLines.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { readTripTime } from '#lib/franja.ts';
	import { addDays, formatInstantTime, formatLongDay, formatShortDay } from '#lib/datetime.ts';
	import {
		moneyLines,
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
	import { formatNameAndReach } from '#lib/whatsapp.ts';
	import type { PageProps } from './$types';
	import { page } from '$app/state';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Select from '#lib/components/Select.svelte';
	import { whatsappUsernameHref } from '#lib/whatsapp.ts';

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

	const PROTO_VARIANTS = [
		{ key: '0', name: 'Hoy: 5 casillas' },
		{ key: 'A', name: 'Chips, ninguno marcado' },
		{ key: 'B', name: 'Dos menús' },
		{ key: 'C', name: 'Un chip «Filtrar»' },
		{ key: 'D', name: 'Lista por dirección, sin tarjetas' },
		{ key: 'E', name: 'Hoy + llamar + desglose' }
	];
	const DIRECTIONS = ['delivery', 'pickup'] as const;
	const DIRECTION_TITLES = { delivery: 'Entregas', pickup: 'Recogidas' };

	function metaOf(row: DispatchRow): string {
		const money = moneyLines(row, row.direction).map((line) => `${line.label} ${line.amount}`);
		const extensions = row.extensionIds.map((extensionId) => `Sigue en #${extensionId}`);
		return [`#${row.id}`, ...money, ...extensions].join(' · ');
	}

	function goToDay(event: Event & { currentTarget: HTMLInputElement }) {
		const url = new URL(page.url.href);
		url.searchParams.set('fecha', event.currentTarget.value);
		globalThis.location.assign(url);
	}
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');

	let chipDirections = $state<DirectionFilter[]>([]);
	let chipMovers = $state<MoverFilter[]>([]);
	let menuDirection = $state<DirectionFilter | ''>('');
	let menuMover = $state<MoverFilter | ''>('');
	let isPanelOpen = $state(false);

	function orAll<Tile>(picked: Tile[], all: readonly Tile[]): Tile[] {
		return 0 === picked.length ? [...all] : picked;
	}

	const prototypeFilters = $derived.by((): DispatchFilters => {
		if ('0' === variant || 'E' === variant) {
			return filters;
		}
		if ('A' === variant) {
			return {
				directions: orAll(chipDirections, DIRECTION_FILTERS),
				movers: orAll(chipMovers, MOVER_FILTERS)
			};
		}
		return {
			directions: orAll(menuDirection ? [menuDirection] : [], DIRECTION_FILTERS),
			movers: orAll(menuMover ? [menuMover] : [], MOVER_FILTERS)
		};
	});
	const activeCount = $derived(('' === menuDirection ? 0 : 1) + ('' === menuMover ? 0 : 1));

	function clearPrototypeFilters() {
		chipDirections = [];
		chipMovers = [];
		menuDirection = '';
		menuMover = '';
		remember(ALL_DISPATCH_FILTERS);
	}

	function phoneHref(phone: string): string {
		return `tel:+${phone}`;
	}

	function whatsappHref(row: DispatchRow): string | null {
		if (row.clientWhatsapp) {
			return whatsappUsernameHref(row.clientWhatsapp);
		}
		return row.clientPhone ? `https://wa.me/${row.clientPhone}` : null;
	}

	const rows = $derived(filterDispatchRows(day.rows, prototypeFilters));
	const isFiltered = $derived(!isEveryTileTicked(prototypeFilters));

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
		if (row.isLate && 'E' === variant) {
			return `${formatShortDay(row.date)}${null === time ? '' : `, ${time}`}`;
		}
		if (row.isLate) {
			return `Atrasado · ${formatShortDay(row.date)}${null === time ? '' : `, ${time}`}`;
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

	{#if 'D' === variant}
		<div class="d-bar">
			<div class="day__nav">
				{@render dayArrow('‹', 'Día anterior', addDays(day.date, -1))}
				<label class="d-bar__day">
					{isToday ? 'Hoy' : formatShortDay(day.date)}
					<input
						class="d-bar__picker"
						type="date"
						value={day.date}
						aria-label="Escoger día"
						disabled={isOffline}
						onchange={goToDay}
					/>
				</label>
				{@render dayArrow('›', 'Día siguiente', addDays(day.date, 1))}
			</div>
			{#if !isToday}
				<a
					class="link"
					href="{resolve('/(app)/despachos')}?{new URLSearchParams({ fecha: day.today })}"
				>
					Hoy
				</a>
			{/if}
			<div class="d-bar__filter">{@render filterChip()}</div>
		</div>

		<div class="d-cols">
			{#each DIRECTIONS as direction (direction)}
				{@const group = rows.filter((row) => direction === row.direction)}
				<section class="d-col">
					<h2 class="d-col__title">
						{DIRECTION_TITLES[direction]} <span class="d-col__count">{group.length}</span>
					</h2>
					{#each group as row (`${row.direction}-${row.id}`)}
						{@const whatsapp = whatsappHref(row)}
						<div class="d-row">
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- rowHref() builds it with resolve() -->
							<a class="d-row__link" href={rowHref(row)}>
								<span class={['d-row__time', row.isLate && 'd-row__time--late']}>{when(row)}</span>
								<span class="d-row__body">
									<span class="d-row__top">
										<b class="d-row__client">{row.clientName}</b>
										{#if row.hasNotes}<NotesMark />{/if}
									</span>
									<span class="d-row__address">
										{isCompanyTrip(row) ? row.address1 : methodLabel(row)}
									</span>
									<span class="d-row__meta">{metaOf(row)}</span>
									{#if row.modifiedAfterStaging}
										<span class="d-row__warn">Modificado después de separado</span>
									{/if}
								</span>
								<span class="d-row__badges">
									<Badge tone={ORDER_STATUS_TONES[row.status]}>
										{ORDER_STATUS_LABELS[row.status]}
									</Badge>
									{#if row.hasIncident}<Badge tone="error">Con novedad</Badge>{/if}
								</span>
							</a>
							{#if row.clientPhone || whatsapp}
								<span class="d-row__reach">
									{#if row.clientPhone}
										<IconButton
											icon="phone"
											label="Llamar a {row.clientName}"
											href={phoneHref(row.clientPhone)}
										/>
									{/if}
									{#if whatsapp}
										<IconButton
											icon="whatsapp"
											label="WhatsApp a {row.clientName}"
											href={whatsapp}
											target="_blank"
											rel="noopener"
										/>
									{/if}
								</span>
							{/if}
						</div>
					{:else}
						<p class="d-empty">
							{0 === day.rows.length ? 'Nada este día.' : 'Ninguna con estos filtros.'}
						</p>
					{/each}
				</section>
			{/each}
		</div>
	{:else}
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

		{#if '0' === variant || 'E' === variant}
			<div class="filters">
				<div class="filters__group filters__group--direction" role="group" aria-label="Dirección">
					{#each DIRECTION_FILTERS as direction (direction)}
						{@const isTicked = filters.directions.includes(direction)}
						<label class={['tile', isTicked && 'tile--ticked']}>
							<input
								type="checkbox"
								checked={isTicked}
								onchange={() => toggleDirection(direction)}
							/>
							<span class="tile__glyph" aria-hidden="true">
								{DIRECTION_FILTER_ARROWS[direction]}
							</span>
							{DIRECTION_FILTER_LABELS[direction]}
							{#if isTicked}<span class="tile__check"><Icon name="check" /></span>{/if}
						</label>
					{/each}
				</div>
				<div
					class="filters__group filters__group--mover"
					role="group"
					aria-label="Quién transporta"
				>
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
		{:else if 'A' === variant}
			<div class="chip-row proto-chips" role="group" aria-label="Filtrar despachos">
				{#each DIRECTION_FILTERS as direction (direction)}
					<label class="proto-chip">
						<input type="checkbox" bind:group={chipDirections} value={direction} />
						{DIRECTION_FILTER_ARROWS[direction]}
						{DIRECTION_FILTER_LABELS[direction]}
					</label>
				{/each}
				<span class="proto-chips__divider" aria-hidden="true"></span>
				{#each MOVER_FILTERS as mover (mover)}
					<label class="proto-chip">
						<input type="checkbox" bind:group={chipMovers} value={mover} />
						<Icon name={MOVER_ICONS[mover]} />
						{MOVER_FILTER_LABELS[mover]}
					</label>
				{/each}
			</div>
		{:else if 'B' === variant}
			<div class="proto-menus">
				<span class="meta">Dirección</span>
				<span class="meta">Quién transporta</span>
				<Select aria-label="Dirección" bind:value={menuDirection}>
					<option value="">Todo</option>
					{#each DIRECTION_FILTERS as direction (direction)}
						<option value={direction}>{DIRECTION_FILTER_LABELS[direction]}</option>
					{/each}
				</Select>
				<Select aria-label="Quién transporta" bind:value={menuMover}>
					<option value="">Todos</option>
					{#each MOVER_FILTERS as mover (mover)}
						<option value={mover}>{MOVER_FILTER_LABELS[mover]}</option>
					{/each}
				</Select>
			</div>
		{:else}
			{@render filterChip()}
		{/if}
		{#if isFiltered}
			<p class="count">Mostrando {rows.length} de {day.rows.length} despachos</p>
		{/if}

		<div class={['E' !== variant && 'proto-grid']}>
			{#each rows as row (`${row.direction}-${row.id}`)}
				{@const whatsapp = whatsappHref(row)}
				<div class={['proto-trip', 'E' === variant && 'proto-trip--aligned']}>
					<Card href={rowHref(row)} modified={row.modifiedAfterStaging}>
						{#snippet head()}
							<b class="row__id">#{row.id}</b>
							<span class="badges">
								<Badge tone={ORDER_STATUS_TONES[row.status]}>
									{ORDER_STATUS_LABELS[row.status]}
								</Badge>
								{#if row.isLate && 'E' === variant}<Badge tone="error">Atrasado</Badge>{/if}
								{#if row.hasIncident}
									<Badge tone="error">Con novedad</Badge>
								{/if}
								{#if row.hasNotes}<NotesMark />{/if}
							</span>
						{/snippet}
						<p
							class={[
								'row__when',
								row.isLate && 'row__when--late',
								!row.isLate && null === row.time && 'row__when--none',
								isFranja(row) && 'row__when--franja',
								'E' === variant && `row__when--${row.direction}`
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
						{#if row.clientPhone || whatsapp}<div
								class={['proto-trip__spacer', 'E' === variant && 'proto-trip__spacer--roomy']}
							></div>{/if}
					</Card>
					{#if row.clientPhone || whatsapp}
						<div class={['proto-trip__reach', 'E' === variant && 'proto-trip__reach--roomy']}>
							{#if row.clientPhone}
								<IconButton
									icon="phone"
									label="Llamar a {row.clientName}"
									href={phoneHref(row.clientPhone)}
								/>
							{/if}
							{#if whatsapp}
								<IconButton
									icon="whatsapp"
									label="WhatsApp a {row.clientName}"
									href={whatsapp}
									target="_blank"
									rel="noopener"
								/>
							{/if}
						</div>
					{/if}
				</div>
			{:else}
				<p class="empty">
					{#if 0 === day.rows.length}
						{isToday ? 'Hoy' : 'Este día'} no hay entregas ni recogidas.
					{:else}
						Ningún despacho de este día coincide con los filtros.
						<br /><button type="button" class="empty__reset" onclick={clearPrototypeFilters}>
							Mostrar todos
						</button>
					{/if}
				</p>
			{/each}
		</div>
	{/if}
	<PrototypeSwitcher variants={PROTO_VARIANTS} />
</Screen>

{#snippet filterChip()}
	<div class="proto-filter">
		<div class="chip-row">
			<button
				type="button"
				class={['proto-chip', 'proto-chip--button', 0 < activeCount && 'proto-chip--on']}
				aria-expanded={isPanelOpen}
				onclick={() => (isPanelOpen = !isPanelOpen)}
			>
				Filtrar{0 < activeCount ? ` · ${activeCount}` : ''}
				<span aria-hidden="true">{isPanelOpen ? '▴' : '▾'}</span>
			</button>
			{#if menuDirection}
				<button
					type="button"
					class="proto-chip proto-chip--on"
					onclick={() => (menuDirection = '')}
				>
					{DIRECTION_FILTER_LABELS[menuDirection]} <span aria-hidden="true">×</span>
				</button>
			{/if}
			{#if menuMover}
				<button type="button" class="proto-chip proto-chip--on" onclick={() => (menuMover = '')}>
					{MOVER_FILTER_LABELS[menuMover]} <span aria-hidden="true">×</span>
				</button>
			{/if}
		</div>
		{#if isPanelOpen}
			<div class="proto-panel">
				<fieldset class="proto-panel__group">
					<legend>Dirección</legend>
					<div class="proto-seg">
						<label class="proto-seg__item">
							<input type="radio" bind:group={menuDirection} value="" />Todas
						</label>
						{#each DIRECTION_FILTERS as direction (direction)}
							<label class="proto-seg__item">
								<input type="radio" bind:group={menuDirection} value={direction} />
								{DIRECTION_FILTER_LABELS[direction]}
							</label>
						{/each}
					</div>
				</fieldset>
				<fieldset class="proto-panel__group">
					<legend>Quién transporta</legend>
					<div class="proto-seg">
						<label class="proto-seg__item">
							<input type="radio" bind:group={menuMover} value="" />Todos
						</label>
						{#each MOVER_FILTERS as mover (mover)}
							<label class="proto-seg__item">
								<input type="radio" bind:group={menuMover} value={mover} />
								{MOVER_FILTER_LABELS[mover]}
							</label>
						{/each}
					</div>
				</fieldset>
				<button type="button" class="link proto-panel__done" onclick={() => (isPanelOpen = false)}>
					Listo
				</button>
			</div>
		{/if}
	</div>
{/snippet}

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
	/* PROTOTYPE (#1231) variant D */
	.d-bar {
		display: flex;
		gap: var(--space-4) var(--space-6);
		align-items: center;
		margin-bottom: var(--space-8);
	}

	.d-bar__day {
		position: relative;
		min-width: 6.5rem;
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		text-align: center;
		cursor: pointer;
	}

	.d-bar__picker {
		position: absolute;
		inset: 0;
		width: 100%;
		cursor: pointer;
		opacity: 0;
	}

	.d-bar__filter {
		margin-left: auto;
	}

	.d-bar__filter .proto-filter {
		margin: 0;
	}

	.d-bar__filter .proto-panel {
		right: 0;
		left: auto;
		width: min(90vw, 420px);
	}

	.d-cols {
		display: grid;
		gap: var(--space-10);
	}

	.d-col__title {
		display: flex;
		gap: var(--space-3);
		align-items: baseline;
		padding-bottom: var(--space-3);
		margin: 0;
		font-size: var(--text-lg);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.d-col__count {
		font-size: var(--text-base);
		font-weight: var(--weight-regular);
		color: var(--text-secondary);
	}

	.d-row {
		position: relative;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.d-row__link {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: 'time badges' 'body body';
		gap: var(--space-2) var(--space-5);
		align-items: start;
		padding: var(--space-6) 0 var(--space-6);
		color: inherit;
		text-decoration: none;
	}

	.d-row__link:hover .d-row__client {
		text-decoration: underline;
	}

	.d-row__time {
		grid-area: time;
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		line-height: 1.35;
	}

	.d-row__time--late {
		color: var(--warning-fg);
	}

	.d-row__body {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		grid-area: body;
		min-width: 0;
		padding-right: 96px;
	}

	.d-row__top {
		display: flex;
		gap: var(--space-3);
		align-items: center;
	}

	.d-row__client {
		font-size: var(--text-base);
	}

	.d-row__address {
		font-size: var(--text-sm);
	}

	.d-row__meta {
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	.d-row__warn {
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--warning-fg);
	}

	.d-row__badges {
		grid-area: badges;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		align-items: flex-end;
	}

	.d-row__reach {
		position: absolute;
		right: 0;
		bottom: var(--space-4);
		display: flex;
		gap: var(--space-2);
		color: var(--text-secondary);
	}

	.d-row__reach :global(.icon-btn) {
		color: var(--text-secondary);
	}

	.d-empty {
		padding: var(--space-7) 0;
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	@container (width >= 1024px) {
		.d-row__link {
			grid-template-columns: 6rem minmax(0, 1fr) auto;
			grid-template-areas: 'time body badges';
		}

		.d-row__body {
			padding-right: 0;
		}

		.d-cols {
			grid-template-columns: 1fr 1fr;
			gap: var(--space-12);
			align-items: start;
		}
	}

	/* PROTOTYPE (#1231) */
	.proto-chips {
		flex-wrap: wrap;
		align-items: center;
		padding-bottom: var(--space-2);
		margin-bottom: var(--space-7);
	}

	.proto-chips__divider {
		flex: none;
		width: 1px;
		height: 28px;
		background: var(--border-default);
	}

	.proto-chip {
		position: relative;
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		gap: var(--space-2);
		align-items: center;
		min-height: 48px;
		padding: 0 var(--space-6);
		font: 500 var(--text-base) / 1.2 var(--font-sans);
		color: var(--text-body);
		white-space: nowrap;
		cursor: pointer;
		background: var(--control-bg);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.proto-chip input {
		position: absolute;
		pointer-events: none;
		opacity: 0;
	}

	.proto-chip:has(input:checked)::before {
		content: '✓';
	}

	.proto-chip:has(input:checked),
	.proto-chip--on {
		font-weight: var(--weight-semibold);
		color: var(--selected-fg);
		background: var(--selected-bg);
		border-color: var(--selected-border);
	}

	.proto-chip :global(svg) {
		width: 18px;
		height: 18px;
	}

	.proto-menus {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-1) var(--space-4);
		max-width: 520px;
		margin-bottom: var(--space-7);
	}

	.proto-filter {
		position: relative;
		margin-bottom: var(--space-7);
	}

	.proto-panel {
		position: absolute;
		top: calc(100% + var(--space-2));
		left: 0;
		z-index: 10;
		box-sizing: border-box;
		display: grid;
		gap: var(--space-6);
		width: min(100%, 420px);
		padding: var(--space-7);
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-card);
		box-shadow: 0 8px 24px rgb(0 0 0 / 12%);
	}

	.proto-panel__group {
		padding: 0;
		margin: 0;
		border: 0;
	}

	.proto-panel__group legend {
		margin-bottom: var(--space-3);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
	}

	.proto-seg {
		display: grid;
		grid-auto-columns: 1fr;
		grid-auto-flow: column;
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.proto-seg__item {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		font-size: var(--text-sm);
		cursor: pointer;
		background: var(--control-bg);
	}

	.proto-seg__item + .proto-seg__item {
		border-left: var(--border-w) solid var(--control-border);
	}

	.proto-seg__item input {
		position: absolute;
		opacity: 0;
	}

	.proto-seg__item:has(input:checked) {
		font-weight: var(--weight-semibold);
		color: var(--selected-fg);
		background: var(--selected-bg);
	}

	.proto-panel__done {
		justify-self: end;
		min-height: var(--tap-min);
		font: inherit;
		background: none;
		border: 0;
	}

	.proto-trip {
		position: relative;
	}

	.proto-trip__spacer {
		height: 44px;
	}

	.proto-trip__reach {
		position: absolute;
		right: var(--space-6);
		bottom: calc(var(--space-5) + var(--space-5));
		display: flex;
		gap: var(--space-3);
	}

	.proto-trip__spacer--roomy {
		height: 48px;
	}

	.proto-trip--aligned :global(.card-link)::after {
		right: var(--space-8);
	}

	.proto-trip--aligned :global(.card__head) {
		margin-right: calc(var(--space-8) - var(--space-14));
	}

	.proto-trip__reach--roomy {
		right: calc(var(--space-8) + 1px);
		gap: var(--space-12);
	}

	.proto-trip__reach--roomy :global(.icon-btn) {
		min-width: 48px;
		min-height: 48px;
	}

	@container (width >= 1024px) {
		.proto-grid {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 0 var(--space-6);
			align-items: start;
		}

		.proto-grid > .empty {
			grid-column: 1 / -1;
		}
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
		font-size: var(--text-xs);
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
		color: var(--neutral-0);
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

	.row__when--franja {
		width: fit-content;
		padding-inline: var(--space-2);
		color: var(--info-fg);
		background: var(--info-bg);
		border-radius: var(--radius-sm);
	}

	.row__when--none {
		font-weight: var(--weight-semibold);
		color: var(--text-secondary);
	}

	.row__when--delivery {
		color: var(--info-fg);
	}

	.row__when--pickup {
		color: var(--teal-fg);
	}

	.row__when--pickup.row__when--franja {
		background: var(--teal-bg);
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
