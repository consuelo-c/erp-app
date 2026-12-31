<!-- PROTOTYPE (#1378): variant C, read-first list with per-row editing. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { INCIDENT_OUTCOME_LABELS, RESPONSIBLE_PARTY_LABELS } from '#lib/labels.ts';
	import type { IncidentOutcome, ResponsibleParty } from '#lib/server/services/incidents.ts';
	import ProductPicker from '../../ProductPicker.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type Line = PageData['lines'][number];
	type Row = {
		key: number;
		productId: number;
		name: string;
		maxQty: number;
		qty: number;
		outcome: IncidentOutcome | null;
		party: ResponsibleParty;
	};

	const OUTCOMES = Object.keys(INCIDENT_OUTCOME_LABELS) as IncidentOutcome[];
	const PARTIES = Object.keys(RESPONSIBLE_PARTY_LABELS) as ResponsibleParty[];
	const SUBTRACTING: readonly (IncidentOutcome | null)[] = ['LOST', 'UNRECOVERABLE'];
	const GROUPS: (IncidentOutcome | null)[] = [...OUTCOMES, null];

	function maxOf(productId: number): number {
		return data.lines.find((line) => line.id === productId)?.qty ?? 1;
	}

	function initialRows(): Row[] {
		if (data.current) {
			const party = data.current.responsibleParty;
			return data.current.items.map((item, key) => ({
				key,
				productId: item.product_id,
				name: item.name,
				maxQty: maxOf(item.product_id),
				qty: item.qty,
				outcome: item.outcome,
				party
			}));
		}
		return data.lines.slice(0, 2).map((line, key) => ({
			key,
			productId: line.id,
			name: line.name,
			maxQty: line.qty,
			qty: Math.min(2, line.qty),
			outcome: 0 === key ? 'LOST' : 'RECOVERABLE',
			party: 0 === key ? 'UNDETERMINED' : 'CLIENT'
		}));
	}

	const baseline = data.current?.items.filter((item) => SUBTRACTING.includes(item.outcome)) ?? [];

	let canSetResponsible = $state(data.canSetResponsible);
	let rows = $state<Row[]>(initialRows());
	let nextKey = rows.length;
	let openKey = $state<number | null>(null);
	let description = $state(data.current?.description ?? '');
	let isConfirmOpen = $state(false);
	let isSaved = $state(false);

	const backHref = $derived(resolve('/(app)/despachos/[id]', { id: String(data.order.id) }));

	const isLocked = (row: Row) => 'UNDETERMINED' !== row.party && !canSetResponsible;
	const units = (list: Row[]) => list.reduce((sum, row) => sum + row.qty, 0);
	const groupRows = (outcome: IncidentOutcome | null) =>
		rows.filter((row) => row.outcome === outcome);
	const caption = (row: Row) => `${row.qty} × ${row.name}`;

	function room(row: Row): number {
		const others = rows.filter((each) => each !== row && each.productId === row.productId);
		return row.maxQty - units(others);
	}

	function toggle(row: Row) {
		if (!isLocked(row)) {
			openKey = openKey === row.key ? null : row.key;
		}
	}

	function add(line: Line) {
		const row: Row = {
			key: nextKey++,
			productId: line.id,
			name: line.name,
			maxQty: line.qty,
			qty: 1,
			outcome: null,
			party: 'UNDETERMINED'
		};
		rows.push(row);
		openKey = row.key;
	}

	function remove(row: Row) {
		rows = rows.filter((each) => each !== row);
		openKey = null;
	}

	function totalsOf(items: { product_id: number; qty: number }[]): Map<number, number> {
		const totals = new Map<number, number>();
		for (const item of items) {
			totals.set(item.product_id, (totals.get(item.product_id) ?? 0) + item.qty);
		}
		return totals;
	}

	const changes = $derived.by(() => {
		const before = totalsOf(baseline);
		const now = totalsOf(
			rows
				.filter((row) => SUBTRACTING.includes(row.outcome))
				.map((row) => ({ product_id: row.productId, qty: row.qty }))
		);
		return [...new Set([...before.keys(), ...now.keys()])]
			.map((id) => ({
				name:
					data.lines.find((line) => line.id === id)?.name ??
					rows.find((row) => row.productId === id)?.name ??
					'',
				delta: (now.get(id) ?? 0) - (before.get(id) ?? 0)
			}))
			.filter((change) => 0 !== change.delta);
	});

	function changeLine({ name, delta }: { name: string; delta: number }) {
		return 0 < delta ? `${name}: salen ${delta} más` : `${name}: vuelven ${-delta}`;
	}

	function save() {
		isConfirmOpen = false;
		isSaved = true;
		openKey = null;
	}
</script>

<svelte:head><title>Novedades · Pedido #{data.order.id} · Banquetes Consuelo C</title></svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Novedades" {backHref} />
	{/snippet}

	<p class="meta lead">Pedido #{data.order.id} · {data.order.clientName}</p>
	<div class="dev">
		<span class="meta">Prototipo: ver como</span>
		<Chip
			type="radio"
			name="dev-role"
			label="Bodega"
			checked={!canSetResponsible}
			onchange={() => (canSetResponsible = false)}
		/>
		<Chip
			type="radio"
			name="dev-role"
			label="Gerente"
			checked={canSetResponsible}
			onchange={() => (canSetResponsible = true)}
		/>
	</div>
	{#if !data.current}
		<p class="note">Prototipo: este pedido no tiene novedad, se muestran dos filas de ejemplo.</p>
	{/if}
	{#if isSaved}
		<Notice tone="success">Novedad guardada (prototipo)</Notice>
	{/if}

	<div class="layout">
		<section class="layout__list">
			<h2 class="section-title">Productos</h2>
			{#each GROUPS as outcome (outcome ?? 'none')}
				{@const members = groupRows(outcome)}
				{#if members.length}
					<h3 class="group">
						{null === outcome ? 'Sin resultado' : INCIDENT_OUTCOME_LABELS[outcome]}
						<span class="meta">· {units(members)} unidades</span>
					</h3>
					<ul class="detail-list">
						{#each members as row (row.key)}
							<li class="detail-list__row--plain row" class:row--open={openKey === row.key}>
								<div class="row__line">
									<button
										class="row__main"
										type="button"
										aria-expanded={openKey === row.key}
										disabled={isLocked(row)}
										onclick={() => toggle(row)}
									>
										<span class="row__name">{caption(row)}</span>
										<Badge tone={'UNDETERMINED' === row.party ? 'warning' : undefined}>
											{RESPONSIBLE_PARTY_LABELS[row.party]}
										</Badge>
									</button>
									{#if isLocked(row)}
										<span class="row__lock" title="Bloqueada: ya tiene responsable">
											<Icon name="lock" />
										</span>
									{:else}
										<IconButton
											icon="edit"
											size="lg"
											label="Editar {row.name}"
											onclick={() => toggle(row)}
										/>
									{/if}
								</div>
								{#if openKey === row.key}
									<div class="row__edit">
										<div class="stepper">
											<Button
												variant="outlined"
												inline
												type="button"
												aria-label="Menos"
												disabled={row.qty <= 1}
												onclick={() => (row.qty -= 1)}>−</Button
											>
											<input
												class="stepper__qty"
												type="number"
												inputmode="numeric"
												aria-label="Cantidad de {row.name}"
												min="1"
												max={room(row)}
												bind:value={row.qty}
											/>
											<Button
												variant="outlined"
												inline
												type="button"
												aria-label="Más"
												disabled={row.qty >= room(row)}
												onclick={() => (row.qty += 1)}>+</Button
											>
											<span class="meta">de {row.maxQty} en el pedido</span>
										</div>
										<div class="chip-row" role="radiogroup" aria-label="Resultado">
											{#each OUTCOMES as option (option)}
												<Chip
													type="radio"
													name="outcome-{row.key}"
													label={INCIDENT_OUTCOME_LABELS[option]}
													checked={option === row.outcome}
													onchange={() => (row.outcome = option)}
												/>
											{/each}
										</div>
										{#if canSetResponsible}
											<p class="meta">Responsable</p>
											<div class="chip-row" role="radiogroup" aria-label="Responsable">
												{#each PARTIES as party (party)}
													<Chip
														type="radio"
														name="party-{row.key}"
														label={RESPONSIBLE_PARTY_LABELS[party]}
														checked={party === row.party}
														onchange={() => (row.party = party)}
													/>
												{/each}
											</div>
										{:else}
											<p class="note">Responsable: lo define Ventas, un Gerente o Administrador.</p>
										{/if}
										<Button variant="outlined" type="button" onclick={() => remove(row)}>
											Quitar
										</Button>
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			{/each}
			{#if 0 === rows.length}
				<p class="note">Sin productos: al guardar, el inventario se devuelve.</p>
			{/if}
			<ProductPicker
				products={data.lines}
				namesOnly
				triggerLabel="Agregar producto del pedido"
				onpick={add}
			/>
		</section>

		<aside class="layout__side">
			<Field label="Descripción" id="novedad_description" hint="Obligatoria.">
				<Textarea id="novedad_description" required bind:value={description} />
			</Field>
			<div class="summary">
				<b>Descuenta del inventario</b>
				{#if changes.length}
					<ul>
						{#each changes as change (change.name)}
							<li>{changeLine(change)}</li>
						{/each}
					</ul>
				{:else}
					<p class="meta">El inventario no cambia.</p>
				{/if}
			</div>
		</aside>
	</div>

	<div class="screen__action">
		<Button href={backHref} variant="outlined">Cancelar</Button>
		<Button type="button" onclick={() => (isConfirmOpen = true)}>Guardar novedad</Button>
	</div>

	{#if data.older.length}
		<h2 class="section-title older">Novedades anteriores</h2>
		{#each data.older as old (old.id)}
			<ul class="detail-list">
				{#each old.items as item (item.product_id + String(item.outcome))}
					<li class="detail-list__row--plain">
						<span>{item.qty} × {item.name} · {INCIDENT_OUTCOME_LABELS[item.outcome!]}</span>
						<Badge>{RESPONSIBLE_PARTY_LABELS[old.responsibleParty]}</Badge>
					</li>
				{/each}
			</ul>
		{/each}
	{/if}
</Screen>

<Modal
	bind:open={isConfirmOpen}
	title="¿Guardar la novedad del pedido #{data.order.id}?"
	body={0 < changes.length ? 'Cambia el inventario:' : 'El inventario no cambia.'}
>
	{#if changes.length}
		<ul class="confirm__items">
			{#each changes as change (change.name)}<li>{changeLine(change)}</li>{/each}
		</ul>
	{/if}
	<p class="confirm__text">Lo recuperable no descuenta; quitar una fila devuelve su inventario.</p>
	{#snippet actions()}
		<Button type="button" variant="outlined" onclick={() => (isConfirmOpen = false)}>Volver</Button>
		<Button type="button" size="md" onclick={save}>Guardar</Button>
	{/snippet}
</Modal>

<style>
	p {
		margin: 0;
	}
	.lead,
	.dev,
	.note {
		margin-bottom: var(--space-6);
	}
	.dev {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		align-items: center;
	}
	.layout {
		display: grid;
		gap: var(--space-9);
	}
	@media (min-width: 900px) {
		.layout {
			grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
			align-items: start;
		}
	}
	.layout__side {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
	}
	.group {
		margin: var(--space-8) 0 var(--space-3);
		font-size: var(--text-base);
	}
	.row__line {
		display: flex;
		gap: var(--space-3);
		align-items: center;
	}
	.row__main {
		display: flex;
		flex: 1;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		min-height: var(--tap-min);
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
	}
	.row__main:disabled {
		cursor: default;
	}
	.row__name {
		font-weight: var(--weight-semibold);
	}
	.row__lock {
		display: grid;
		place-items: center;
		width: var(--tap-min);
		height: var(--tap-min);
	}
	.row__edit {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-5) 0 var(--space-3);
	}
	.stepper {
		display: flex;
		gap: var(--space-4);
		align-items: center;
	}
	.stepper > :global(.btn) {
		width: var(--tap-min);
		height: var(--tap-min);
		padding: 0;
		font-size: 22px;
	}
	.stepper__qty {
		box-sizing: border-box;
		width: 72px;
		height: var(--tap-min);
		padding: 0;
		font: var(--type-input);
		font-weight: var(--weight-bold);
		color: var(--text-body);
		text-align: center;
		appearance: textfield;
		outline: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}
	.stepper__qty:focus-visible {
		box-shadow: var(--focus-ring);
	}
	.summary {
		padding: var(--space-6);
		background: var(--surface-card);
		border: var(--border-w) solid var(--field-border);
		border-radius: var(--radius-input);
	}
	.summary ul,
	.confirm__items {
		padding-left: var(--space-9);
		margin: var(--space-3) 0 0;
		font-weight: var(--weight-semibold);
		line-height: 1.5;
	}
	.confirm__text {
		margin-top: var(--space-4);
	}
	.older {
		margin-top: var(--space-10);
	}
</style>
