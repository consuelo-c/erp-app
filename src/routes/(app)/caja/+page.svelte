<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ActionMenu from '$lib/components/ActionMenu.svelte';
	import BottomSheet from '$lib/components/BottomSheet.svelte';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import Input from '$lib/components/Input.svelte';
	import NotesMark from '$lib/components/NotesMark.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import SearchButton from '$lib/components/SearchButton.svelte';
	import Select from '$lib/components/Select.svelte';
	import {
		formatInstant,
		formatInstantTime,
		formatLongDay,
		formatPeriod,
		formatShortDay
	} from '$lib/datetime';
	import { formatBalance, formatPesos, formatReceiptNumber, formatSignedPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import type {
		CashBookEntry,
		CashConcept,
		MovementScreen,
		ReceiptReference
	} from '$lib/server/services/cash';
	import NoteThread from '../NoteThread.svelte';
	import type { PageProps } from './$types';

	// An auditable record, not a day's close: no opening balance, and the net mixes cash with
	// transfers. Rows on a phone, a wider table from 1024px; the filters in a sheet on a phone and
	// under a toggle on a desktop, both a GET form, so a filtered book is a URL. A movement's detail
	// is the same URL plus `?movimiento=`: its own view on a phone, a side panel on a desktop.
	let { data, form }: PageProps = $props();

	const movement = $derived(data.movement);

	const filters = $derived(data.book.filters);
	const entries = $derived(data.book.entries);
	const totals = $derived(data.book.totals);

	const period = $derived(formatPeriod(filters.from, filters.to));
	// The filters beyond the period, counted the way the screen reads them: «2 filtros más».
	const extraCount = $derived(
		[
			filters.direction,
			0 === filters.concepts.length ? undefined : filters.concepts,
			filters.method,
			filters.order,
			filters.employee,
			filters.min,
			filters.max,
			filters.text
		].filter((value) => undefined !== value).length
	);
	const extras = $derived(
		0 === extraCount ? '' : ` · ${extraCount} ${1 === extraCount ? 'filtro más' : 'filtros más'}`
	);
	const net = $derived(formatBalance(totals.net));

	let isSheetOpen = $state(false);
	// The phone's view and the desktop's panel each have their own «Agregar nota» dialog.
	let isAddNoteOpen = $state({ phone: false, panel: false });
	let areFiltersShown = $state(false);

	type FilterChoice = {
		name: string;
		label: string;
		current: string;
		options: [value: string, label: string][];
	};

	// '' is «no filter»: the chips call it «Todos».
	const DIRECTION_OPTIONS: FilterChoice['options'] = [
		['', 'Entradas y salidas'],
		['IN', 'Entradas'],
		['OUT', 'Salidas']
	];
	const METHOD_OPTIONS: FilterChoice['options'] = [
		['', 'Todos'],
		...Object.entries(PAYMENT_METHOD_LABELS)
	];

	const directionChoice = $derived<FilterChoice>({
		name: 'tipo',
		label: 'Tipo',
		options: DIRECTION_OPTIONS,
		current: filters.direction ?? ''
	});
	const methodChoice = $derived<FilterChoice>({
		name: 'metodo',
		label: 'Método',
		options: METHOD_OPTIONS,
		current: filters.method ?? ''
	});

	// The link: the cuenta de cobro whose payment it's part of, else the order it belongs to, the
	// payroll week it pays, or a standalone movement's party.
	function link(entry: CashBookEntry): string {
		if (null !== entry.receivableId) {
			return `cuenta de cobro Nº ${entry.receivableId}`;
		}
		if (null !== entry.orderId) {
			return `pedido #${entry.orderId}`;
		}
		return null === entry.weekNumber ? (entry.payee ?? '') : `Semana ${entry.weekNumber}`;
	}

	// Where its link opens, when it has somewhere to.
	function originHref(entry: CashBookEntry): string | undefined {
		if (null !== entry.receivableId) {
			return resolve('/(app)/cuentas-de-cobro/[id]', { id: String(entry.receivableId) });
		}
		if (null !== entry.orderId) {
			return resolve('/(app)/pedidos/[id]', { id: String(entry.orderId) });
		}
		return undefined;
	}

	// Who the money went to or came from: the employee paid, or the payee.
	function party(entry: Pick<CashBookEntry, 'employeeName' | 'payee'>): string {
		return entry.employeeName ?? entry.payee ?? '';
	}

	function joined(...parts: (string | null)[]): string {
		return parts.filter(Boolean).join(' · ');
	}

	// A phone's second line: what it was and for whom.
	function summary(entry: CashBookEntry): string {
		if (null === entry.weekNumber && undefined === originHref(entry)) {
			return joined(entry.description, entry.payee);
		}
		return joined(link(entry), party(entry));
	}

	// On a tablet the detail floats over the book: collapsed to a strip until a movement is picked,
	// and ✕ collapses it again. Picking another movement opens it.
	let isPanelCollapsed = $derived(null === movement);

	// The detail's rows before a movement is picked.
	const EMPTY_DETAIL_LABELS = [
		'Tipo',
		'Descripción',
		'Recibido de / Pagado a',
		'Método',
		'Fecha',
		'Registrado por'
	];

	// A movement just recorded opens here with `?aviso=registrado`: its receipt is what comes next.
	const isJustRecorded = $derived('registrado' === page.url.searchParams.get('aviso'));
	const isJustEdited = $derived('editado' === page.url.searchParams.get('aviso'));

	// The book as filtered, with or without a movement's detail open over it.
	function bookHref(movementId?: number): string {
		const kept = [...page.url.searchParams].filter(
			([name]) => 'movimiento' !== name && 'aviso' !== name
		);
		const opened = undefined === movementId ? [] : [['movimiento', String(movementId)]];
		const query = new URLSearchParams([...kept, ...opened]).toString();
		return `${resolve('/(app)/caja')}${query ? `?${query}` : ''}`;
	}

	function receiptTitle({ amount }: ReceiptReference): string {
		return 0 < amount ? 'Recibo de caja' : 'Comprobante de egreso';
	}

	function receiptName(receipt: ReceiptReference): string {
		return `${receiptTitle(receipt)} # ${formatReceiptNumber(receipt.receiptNumber)}`;
	}

	function printReceiptLabel({ amount }: ReceiptReference): string {
		return 0 < amount ? 'Imprimir recibo de caja' : 'Imprimir comprobante de egreso';
	}

	function receiptHref({ id }: MovementScreen): string {
		const query = new URLSearchParams({ movimiento: String(id) });
		return `${resolve('/(app)/caja/comprobante')}?${query}`;
	}

	// A PAYROLL movement says which week it paid, an order's which order, a cuenta's which cuenta.
	function detailTitle(detail: MovementScreen): string {
		const concept = CASH_CONCEPT_LABELS[detail.concept];
		if (null !== detail.receivableId) {
			return `${concept} · Nº ${detail.receivableId}`;
		}
		if (null !== detail.orderId) {
			return `${concept} · #${detail.orderId}`;
		}
		return null === detail.weekNumber ? concept : `${concept} · semana ${detail.weekNumber}`;
	}

	function editHref({ id }: MovementScreen): string {
		return `${resolve('/(app)/caja/editar')}?${new URLSearchParams({ movimiento: String(id) })}`;
	}

	// Why an edit only takes the text, when «Fecha», method and amount are all locked.
	function textOnlyReason({ lockedFields }: MovementScreen): string | null {
		const reasons = [lockedFields.movement_date, lockedFields.payment_method, lockedFields.amount];
		if (reasons.some((reason) => undefined === reason)) {
			return null;
		}
		return [...new Set(reasons)].join(' ');
	}

	// An offsetting movement is never offset, and a movement is offset at most once.
	function isReversible(detail: MovementScreen): boolean {
		return null === detail.reverses && null === detail.reversedBy;
	}

	function submitOnChange(event: Event & { currentTarget: HTMLFormElement }) {
		event.currentTarget.requestSubmit();
	}
</script>

<svelte:head>
	<title>Libro de caja · Banquetes Consuelo C</title>
</svelte:head>

<!-- Tipo and Método: chips in the phone's sheet, a select on a desktop. -->
{#snippet chips(choice: FilterChoice)}
	<Choice legend={choice.label} layout="scroll">
		{#each choice.options as [value, label] (value)}
			<Chip
				type="radio"
				name={choice.name}
				{value}
				label={'' === value ? 'Todos' : label}
				checked={value === choice.current}
			/>
		{/each}
	</Choice>
{/snippet}

{#snippet select(choice: FilterChoice, prefix: string)}
	<Field label={choice.label} id="{prefix}{choice.name}">
		<Select id="{prefix}{choice.name}" name={choice.name} value={choice.current}>
			{#each choice.options as [value, label] (value)}
				<option {value}>{label}</option>
			{/each}
		</Select>
	</Field>
{/snippet}

{#snippet fields(prefix: string, choice: Snippet<[FilterChoice, string]>)}
	<div class="filters">
		<div class="field-row">
			<Field label="Desde" id="{prefix}desde">
				<Input id="{prefix}desde" name="desde" type="date" value={filters.from} />
			</Field>
			<Field label="Hasta" id="{prefix}hasta">
				<Input id="{prefix}hasta" name="hasta" type="date" value={filters.to} />
			</Field>
		</div>
		{@render choice(directionChoice, prefix)}
		<!-- Several at once, as a profit-and-loss line links here: none ticked is every concept. -->
		<Choice legend="Concepto" layout="scroll">
			{#each Object.entries(CASH_CONCEPT_LABELS) as [concept, label] (concept)}
				<Chip
					name="concepto"
					value={concept}
					{label}
					checked={filters.concepts.includes(concept as CashConcept)}
				/>
			{/each}
		</Choice>
		{@render choice(methodChoice, prefix)}
		<div class="field-row">
			<Field label="Pedido" id="{prefix}pedido">
				<Input
					id="{prefix}pedido"
					name="pedido"
					inputmode="numeric"
					placeholder="#1043"
					value={undefined === filters.order ? '' : `#${filters.order}`}
				/>
			</Field>
			<Field label="Empleado" id="{prefix}empleado">
				<Input
					id="{prefix}empleado"
					name="empleado"
					type="search"
					placeholder="Nombre"
					value={filters.employee ?? ''}
				/>
			</Field>
		</div>
		<div class="field-row">
			<Field label="Valor desde" id="{prefix}minimo">
				<Input
					id="{prefix}minimo"
					name="minimo"
					inputmode="numeric"
					placeholder="$0"
					value={undefined === filters.min ? '' : formatPesos(filters.min)}
				/>
			</Field>
			<Field label="Valor hasta" id="{prefix}maximo">
				<Input
					id="{prefix}maximo"
					name="maximo"
					inputmode="numeric"
					placeholder="Sin límite"
					value={undefined === filters.max ? '' : formatPesos(filters.max)}
				/>
			</Field>
		</div>
		<div class="filters__search">
			<Field label="Buscar" id="{prefix}texto">
				<span class="search">
					<Icon name="search" />
					<Input
						id="{prefix}texto"
						name="texto"
						type="search"
						placeholder="Nombre o descripción"
						value={filters.text ?? ''}
					/>
				</span>
			</Field>
		</div>
	</div>
{/snippet}

{#snippet clearFilters()}
	<Button variant="secondary" size="sm" inline href="{resolve('/(app)/caja')}?limpiar"
		>Limpiar filtros</Button
	>
{/snippet}

{#snippet printReceipt(detail: MovementScreen)}
	<IconButton icon="printer" label={printReceiptLabel(detail)} href={receiptHref(detail)} />
{/snippet}

{#snippet movementDetail(detail: MovementScreen, place: 'phone' | 'panel')}
	{#if isJustRecorded}
		<div class="detail__notice">
			<Notice tone="success">Movimiento registrado con éxito</Notice>
		</div>
	{/if}
	{#if isJustEdited}
		<div class="detail__notice">
			<Notice tone="success">Movimiento editado con éxito</Notice>
		</div>
	{/if}
	<ul class="detail-list">
		<li><span>Tipo</span><span>{0 < detail.amount ? 'Entrada' : 'Salida'}</span></li>
		{#if detail.description}
			<li><span>Descripción</span><span>{detail.description}</span></li>
		{/if}
		<li>
			<span>{0 < detail.amount ? 'Recibido de' : 'Pagado a'}</span><span>{party(detail)}</span>
		</li>
		{#if null !== detail.weekNumber}
			<li><span>Nómina</span><span>Semana {detail.weekNumber}</span></li>
		{/if}
		{#if null !== detail.orderId}
			<li><span>Pedido</span><span>#{detail.orderId}</span></li>
		{/if}
		{#if null !== detail.receivableId}
			<li><span>Cuenta de cobro</span><span>Nº {detail.receivableId}</span></li>
		{/if}
		<li>
			<span>Método</span><span>{detail.otherMethod ?? PAYMENT_METHOD_LABELS[detail.method]}</span>
		</li>
		{#if detail.bankAccount}
			<li>
				<span>{0 < detail.amount ? 'Banco' : 'Cuenta de destino'}</span><span
					>{detail.bankAccount}</span
				>
			</li>
		{/if}
		<li><span>Fecha</span><span>{formatLongDay(detail.movementDate)}</span></li>
		<li><span>Registrado por</span><span>{detail.recordedBy}</span></li>
		<li><span>Registrado el</span><span>{formatInstant(detail.recordedAt)}</span></li>
		<li>
			<span>{receiptTitle(detail)}</span><span># {formatReceiptNumber(detail.receiptNumber)}</span>
		</li>
		{#if detail.reverses}
			<li><span>Corrige</span><span>{receiptName(detail.reverses)}</span></li>
		{/if}
		{#if detail.reversedBy}
			<li><span>Corregido con</span><span>{receiptName(detail.reversedBy)}</span></li>
		{/if}
		<li class="detail-list__row--strong">
			<span>Valor</span><span>{formatSignedPesos(detail.amount)}</span>
		</li>
	</ul>
	{#if detail.edited}
		<p class="meta detail__edited">
			Editado · {detail.edited.by} · {formatInstant(detail.edited.at)}
		</p>
	{/if}
	<NoteThread
		notes={detail.notes}
		recordId={detail.id}
		bind:isAddOpen={isAddNoteOpen[place]}
		addMessage={form?.addNoteMessage}
		changeMessage={form?.changeNoteMessage}
	/>
	<div class="screen__action detail__actions">
		<!-- Where the money came from or went to: its order or cuenta, or the settlement it paid. -->
		{#if originHref(detail)}
			<Button variant="secondary" href={originHref(detail)}>Ver origen</Button>
		{/if}
		{#if detail.settlement}
			<Button
				variant="secondary"
				href="{resolve('/(app)/nomina')}?{new URLSearchParams({
					empleado: String(detail.settlement.employeeId),
					semana: detail.settlement.periodStart
				})}"
			>
				Ver origen
			</Button>
		{/if}
		{#if isReversible(detail)}
			<Button
				variant="secondary"
				href="{resolve('/(app)/caja/registrar')}?{new URLSearchParams({
					corrige: String(detail.id)
				})}"
			>
				Registrar movimiento contrario
			</Button>
		{/if}
		<!-- Printing is an icon by the title, except right after recording: then it's what comes next. -->
		{#if isJustRecorded}
			<Button href={receiptHref(detail)}>{printReceiptLabel(detail)}</Button>
		{/if}
	</div>
	{#if null === detail.allows.edit && textOnlyReason(detail)}
		<p class="note">{textOnlyReason(detail)}</p>
	{:else if isReversible(detail)}
		<p class="note">
			«Editar» corrige un error de digitación. Para corregir el concepto o el origen, registra el
			movimiento contrario.
		</p>
	{/if}
{/snippet}

<div class={['book', { 'book--detail': movement }]}>
	<div class="book__header">
		<ScreenHeader title="Movimientos caja" />
	</div>

	<div class="book__body">
		<div class="book__list">
			<Screen>
				<div class="book__layout">
					<div class="book__intro">
						<div class="desktop-only">
							<div class="book__toolbar">
								<p class="book__period">{period}</p>
								<SearchButton
									appliedCount={extraCount}
									isExpanded={areFiltersShown}
									onclick={() => (areFiltersShown = !areFiltersShown)}
								/>
							</div>
							{#if areFiltersShown}
								<!-- No apply button: a changed field reloads the book. -->
								<form
									method="GET"
									data-sveltekit-keepfocus
									data-sveltekit-noscroll
									onchange={submitOnChange}
								>
									{@render fields('desktop-', select)}
								</form>
							{/if}
							<div class="book__count">
								<p class="meta">
									{entries.length}
									{1 === entries.length ? 'movimiento' : 'movimientos'}{extras}
								</p>
								{#if extraCount}
									{@render clearFilters()}
								{/if}
							</div>
						</div>

						<div class="book__filter phone-only">
							<SearchButton appliedCount={extraCount} onclick={() => (isSheetOpen = true)} />
						</div>

						<p class="meta phone-only">Totales de {period}{extras}</p>

						<!-- The period's net, not a cash balance: it mixes cash with transfers. -->
						<div class="stat-grid">
							<div class="stat stat--income">
								<div class="stat__label">Entradas</div>
								<div class="stat__value">{formatPesos(totals.inflow)}</div>
							</div>
							<div class="stat stat--expense">
								<div class="stat__label">Salidas</div>
								<div class="stat__value">{formatPesos(totals.outflow)}</div>
							</div>
							<div class="stat">
								<div class="stat__label">Neto</div>
								<div class="stat__value">{net}</div>
							</div>
						</div>
					</div>

					<div class="book__records">
						{#if 0 === entries.length}
							<div class="empty">
								<p class="meta">Ningún movimiento coincide con los filtros.</p>
								{@render clearFilters()}
							</div>
						{:else}
							<table class="table phone-only">
								<thead>
									<tr>
										<th>Fecha</th>
										<th>Movimiento</th>
										<th class="num">Valor</th>
									</tr>
								</thead>
								<tbody>
									{#each entries as entry (entry.id)}
										<tr>
											<td class="nowrap">
												{formatShortDay(entry.movementDate)}
												<div class="meta">{formatInstantTime(entry.recordedAt)}</div>
											</td>
											<td>
												<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- bookHref builds it with resolve() -->
												<a class="row-link" href={bookHref(entry.id)}
													>{CASH_CONCEPT_LABELS[entry.concept]}</a
												>
												{#if entry.hasNotes}<NotesMark />{/if}
												<div class="meta">{summary(entry)}</div>
												<div class="meta">
													{joined(PAYMENT_METHOD_LABELS[entry.method], entry.recordedBy)}
												</div>
											</td>
											<td class="num nowrap">
												<b class={0 < entry.amount ? 'income' : 'expense'}>
													{formatSignedPesos(entry.amount)}
												</b>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>

							<table class="table desktop-only">
								<thead>
									<tr>
										<th>Fecha</th>
										<th>Concepto</th>
										<th class="num">Valor</th>
										<th>Método</th>
										<th>Relacionado</th>
										<th>Registró</th>
									</tr>
								</thead>
								<tbody>
									{#each entries as entry (entry.id)}
										<tr class={{ 'table__row--selected': entry.id === movement?.id }}>
											<td class="nowrap">
												{formatShortDay(entry.movementDate)}
												<div class="meta">{formatInstantTime(entry.recordedAt)}</div>
											</td>
											<td>
												<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- bookHref builds it with resolve() -->
												<a class="row-link" href={bookHref(entry.id)}
													>{CASH_CONCEPT_LABELS[entry.concept]}</a
												>
												{#if entry.hasNotes}<NotesMark />{/if}
												<div class="meta">{entry.description ?? party(entry)}</div>
											</td>
											<td class="num nowrap">
												<b class={0 < entry.amount ? 'income' : 'expense'}>
													{formatSignedPesos(entry.amount)}
												</b>
											</td>
											<td>{PAYMENT_METHOD_LABELS[entry.method]}</td>
											<td>
												{#if null !== entry.receivableId}
													<a
														href={resolve('/(app)/cuentas-de-cobro/[id]', {
															id: String(entry.receivableId)
														})}>{link(entry)}</a
													>
												{:else if null !== entry.orderId}
													<a href={resolve('/(app)/pedidos/[id]', { id: String(entry.orderId) })}
														>{link(entry)}</a
													>
												{:else}
													{link(entry)}
												{/if}
											</td>
											<td>{entry.recordedBy}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						{/if}
					</div>

					<!-- Always there on a desktop, empty until a movement is picked, so the book never shifts. -->
					<aside
						class={['book__panel desktop-only', { 'book__panel--collapsed': isPanelCollapsed }]}
					>
						<span class="panel__expand">
							<IconButton
								icon="back"
								label="Mostrar el detalle"
								onclick={() => (isPanelCollapsed = false)}
							/>
						</span>
						<div class="panel__content">
							<div class="panel__head">
								<h2 class="section-title">{movement ? detailTitle(movement) : 'Movimiento'}</h2>
								<div class="panel__icons">
									{#if movement}
										{@render printReceipt(movement)}
										<ActionMenu
											actions={[
												null === movement.allows.edit && {
													label: 'Editar',
													icon: 'edit',
													href: editHref(movement)
												},
												{
													label: 'Agregar nota',
													icon: 'sticky-note',
													onclick: () => (isAddNoteOpen.panel = true)
												}
											]}
										/>
									{/if}
									<span class="panel__close">
										<IconButton
											icon="close"
											label="Ocultar el detalle"
											onclick={() => (isPanelCollapsed = true)}
										/>
									</span>
								</div>
							</div>
							{#if movement}
								{@render movementDetail(movement, 'panel')}
							{:else}
								{@render emptyDetail()}
							{/if}
						</div>
					</aside>
				</div>
			</Screen>
		</div>

		{#if movement}
			<div class="book__detail phone-only">
				<Screen>
					{#snippet header()}
						<ScreenHeader backHref={bookHref()} title={detailTitle(movement)}>
							{#snippet actions()}
								<ActionMenu
									actions={[
										{
											label: printReceiptLabel(movement),
											icon: 'printer',
											href: receiptHref(movement)
										},
										null === movement.allows.edit && {
											label: 'Editar',
											icon: 'edit',
											href: editHref(movement)
										},
										{
											label: 'Agregar nota',
											icon: 'sticky-note',
											onclick: () => (isAddNoteOpen.phone = true)
										}
									]}
								/>
							{/snippet}
						</ScreenHeader>
					{/snippet}
					{@render movementDetail(movement, 'phone')}
				</Screen>
			</div>
		{/if}
	</div>
</div>

{#snippet emptyDetail()}
	<ul class="detail-list">
		{#each EMPTY_DETAIL_LABELS as label (label)}
			<li><span>{label}</span><span>—</span></li>
		{/each}
		<li class="detail-list__row--strong"><span>Valor</span><span>—</span></li>
	</ul>
	<p class="note panel__empty">Selecciona un movimiento para ver su detalle.</p>
{/snippet}

<BottomSheet bind:open={isSheetOpen} title="Buscar">
	<form method="GET" data-sveltekit-noscroll onsubmit={() => (isSheetOpen = false)}>
		{@render fields('phone-', chips)}
		<div class="sheet__actions">
			<Button
				variant="secondary"
				href="{resolve('/(app)/caja')}?limpiar"
				onclick={() => (isSheetOpen = false)}
			>
				Limpiar
			</Button>
			<Button type="submit">Ver movimientos</Button>
		</div>
	</form>
</BottomSheet>

<style>
	p {
		margin: 0;
	}

	/* The title heads the section, and under it the book and, once a movement is open, its
	   detail: instead of the title and the book on a phone, beside the book on a desktop. */
	.book {
		display: flex;
		flex-direction: column;
		height: 100%;
	}

	.book__body {
		flex: 1;
		min-height: 0;
	}

	.book__list,
	.book__detail {
		height: 100%;
	}

	.book--detail .book__header,
	.book--detail .book__list {
		display: none;
	}

	.book__panel {
		background: var(--surface-card);
	}

	/* ✕ and the expand button only exist on a tablet, where the detail floats over the book. */
	.panel__close,
	.panel__expand {
		display: none;
	}

	.detail__notice {
		margin-bottom: var(--space-6);
	}

	.detail__edited {
		margin: var(--space-4) 0 0;
	}

	.detail__actions {
		margin-top: var(--space-10);
	}

	/* The concept is the row's link, and its hit area covers the whole row. */
	.table tbody tr {
		position: relative;
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	.table__row--selected td {
		font-weight: var(--weight-bold);
		background: var(--surface-subtle);
	}

	.desktop-only {
		display: none;
	}

	.nowrap {
		white-space: nowrap;
	}

	.phone-only.meta {
		margin-bottom: var(--space-4);
	}

	.book__filter {
		margin-bottom: var(--space-6);
	}

	/* Stat tiles: the period's totals. */
	.stat-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-4);
	}

	.stat {
		min-width: 0;
		padding: var(--space-5);
		text-align: center;
		background: var(--surface-subtle);
		border-radius: var(--radius-input);
	}

	.stat__label {
		font-size: var(--text-xs);
		color: var(--text-secondary);
	}

	.stat__value {
		font-weight: var(--weight-bold);
	}

	.stat--income .stat__value,
	.income {
		color: var(--income);
	}

	.stat--expense .stat__value,
	.expense {
		color: var(--expense);
	}

	.table {
		width: 100%;
		margin-top: var(--space-9);
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		line-height: 1.5;
		color: var(--text-secondary);
		text-align: left;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: top;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.empty {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		margin-top: var(--space-12);
		text-align: center;
	}

	/* The filters: pairs side by side and the rest full width on a phone, a grid on a desktop. */
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.search {
		position: relative;
		display: block;
	}

	.search :global(.icon) {
		position: absolute;
		top: 50%;
		left: var(--input-icon-inset);
		color: var(--text-disabled);
		pointer-events: none;
		translate: 0 -50%;
	}

	.search :global(.input) {
		padding-left: var(--input-icon-pad);
	}

	.sheet__actions {
		display: flex;
		gap: var(--control-gap);
		margin-top: var(--space-9);
	}

	.sheet__actions > :global(:first-child) {
		flex: 1;
	}

	.sheet__actions > :global(:last-child) {
		flex: 2;
	}

	@container (width >= 1024px) {
		.phone-only,
		.phone-only.meta {
			display: none;
		}

		.desktop-only {
			display: block;
		}

		.book--detail .book__header,
		.book--detail .book__list {
			display: block;
		}

		.book__layout {
			--table-head-h: calc(2 * var(--space-3) + 1.5 * var(--text-label));
		}

		.panel__empty {
			margin-top: var(--space-6);
		}

		.panel__head {
			display: flex;
			gap: var(--space-4);
			align-items: center;
			justify-content: space-between;
			height: var(--table-head-h);
		}

		/* 24px apart, as in ScreenHeader: each 44px target overhangs its glyph by 12px. */
		.panel__icons {
			display: flex;
			flex: none;
			gap: var(--space-12);
			align-items: center;
		}

		/* The icons keep their 44px target, overlapping the head instead of growing it. */
		.panel__icons :global(.icon-btn) {
			margin-block: calc((var(--table-head-h) - 44px) / 2);
		}

		.panel__head .section-title {
			min-width: 0;
			margin: 0;
		}

		/* The panel is narrower than a button's cap: its buttons take its width. */
		.book__panel :global(.btn) {
			max-width: none;
		}

		/* The panel is too narrow for one row: its actions stack. */
		.book__panel .screen__action {
			flex-direction: column;
		}

		.table.desktop-only {
			display: table;
		}

		.book__toolbar {
			display: flex;
			gap: var(--space-8);
			align-items: center;
			justify-content: space-between;
			margin-bottom: var(--space-9);
		}

		.book__period {
			font-size: var(--text-base);
			font-weight: var(--weight-semibold);
			color: var(--text-secondary);
		}

		.filters {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
			gap: var(--space-7);
		}

		/* The pairs become cells of the grid like every other field. */
		.field-row {
			display: contents;
		}

		.filters__search {
			grid-column: 1 / -1;
			max-width: 560px;
		}

		.book__count {
			display: flex;
			gap: var(--space-8);
			align-items: center;
			margin: var(--space-9) 0 var(--space-4);
		}

		.stat-grid {
			max-width: 560px;
		}
	}

	/* A tablet: the detail is a panel over the book's right side, with a shadow saying so. ✕
	   collapses it to a strip with an expand button, and the book underneath reads whole. */
	@container (1024px <= width < 1280px) {
		.book__list {
			position: relative;
		}

		.book__panel {
			position: absolute;
			inset: 0 0 0 auto;
			box-sizing: border-box;
			width: 360px;
			padding: var(--space-8) var(--space-10);
			overflow: auto;
			box-shadow: -8px 0 24px rgb(0 0 0 / 12%);
		}

		.panel__close {
			display: contents;
		}

		.book__panel--collapsed {
			width: 12px;
			padding: 0;
			overflow: visible;
		}

		.book__panel--collapsed .panel__content {
			display: none;
		}

		/* Straddling the strip's edge, so its 44px target stays easy to hit. */
		.book__panel--collapsed .panel__expand {
			position: absolute;
			top: var(--space-8);
			left: -22px;
			display: block;
		}

		.panel__expand :global(.icon-btn) {
			background: var(--surface-card);
			border-radius: var(--radius-round);
			box-shadow: var(--shadow-dialog);
		}
	}

	/* A desktop: Nómina's proportions, the book and the detail in a 320px side column that stays
	   in view while the book scrolls. */
	@container (width >= 1280px) {
		.book__layout {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 320px;
			column-gap: var(--space-12);
			align-items: start;
		}

		.book__intro {
			grid-area: 1 / 1;
		}

		.book__records {
			grid-area: 2 / 1;
		}

		/* Level with the table: its head as tall as the table's header row, so both ink rules
		   share a line. */
		.book__panel {
			position: sticky;
			top: 0;
			grid-area: 2 / 2;
			margin-top: var(--space-9);
		}
	}
</style>
