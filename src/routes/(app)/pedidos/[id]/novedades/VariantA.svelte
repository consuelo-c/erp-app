<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import {
		INCIDENT_OUTCOME_LABELS,
		INCIDENT_OUTCOME_LINES,
		RESPONSIBLE_PARTY_LABELS
	} from '#lib/labels.ts';
	import ProductPicker from '../../ProductPicker.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type Outcome = keyof typeof INCIDENT_OUTCOME_LABELS;
	type Party = keyof typeof RESPONSIBLE_PARTY_LABELS;
	type Row = {
		key: number;
		productId: number;
		name: string;
		orderQty: number;
		qty: number;
		outcome: Outcome | null;
		party: Party;
		wasSaved: boolean;
	};

	const OUTCOMES = Object.keys(INCIDENT_OUTCOME_LABELS) as Outcome[];
	const PARTIES = Object.keys(RESPONSIBLE_PARTY_LABELS) as Party[];
	const SUBTRACTING: Outcome[] = ['LOST', 'UNRECOVERABLE'];

	const hasCurrent = null !== data.current;
	let nextKey = 0;

	function initialRows(): Row[] {
		if (data.current) {
			const party = data.current.responsibleParty as Party;
			return data.current.items.map((item) => ({
				key: nextKey++,
				productId: item.product_id,
				name: item.name,
				orderQty: data.lines.find((line) => line.id === item.product_id)?.qty ?? item.qty,
				qty: item.qty,
				outcome: item.outcome as Outcome,
				party,
				wasSaved: true
			}));
		}
		return data.lines.slice(0, 2).map((line, index) => ({
			key: nextKey++,
			productId: line.id,
			name: line.name,
			orderQty: line.qty,
			qty: 1,
			outcome: index === 0 ? 'LOST' : 'RECOVERABLE',
			party: 'UNDETERMINED',
			wasSaved: false
		}));
	}

	let rows = $state<Row[]>(initialRows());
	let description = $state(data.current?.description ?? '');
	let canSetResponsible = $state(data.canSetResponsible);
	let isConfirmOpen = $state(false);
	let isSaved = $state(false);

	const isLocked = (row: Row) => !canSetResponsible && row.wasSaved && 'UNDETERMINED' !== row.party;
	const isSubtracting = (row: Row) => null !== row.outcome && SUBTRACTING.includes(row.outcome);
	const subtracting = $derived(rows.filter(isSubtracting));
	const recoverable = $derived(rows.filter((row) => 'RECOVERABLE' === row.outcome));

	function add(product: { id: number; name: string; qty: number }) {
		rows.push({
			key: nextKey++,
			productId: product.id,
			name: product.name,
			orderQty: product.qty,
			qty: 1,
			outcome: null,
			party: 'UNDETERMINED',
			wasSaved: false
		});
	}

	function save() {
		isConfirmOpen = false;
		isSaved = true;
	}
</script>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Novedades" backHref="/despachos/{data.order.id}" />
	{/snippet}

	<div class="stack">
		<label class="proto">
			<input type="checkbox" bind:checked={canSetResponsible} />
			Prototipo: ver como {canSetResponsible ? 'Gerente' : 'Bodega'}
		</label>
		<p class="meta">Pedido #{data.order.id} · {data.order.clientName}</p>
		{#if !hasCurrent}
			<p class="note">Prototipo: este pedido no tiene novedad; las filas son de ejemplo.</p>
		{/if}
		{#if isSaved}
			<Notice tone="success">Novedad guardada (prototipo)</Notice>
		{/if}

		<h2 class="section-title">Productos</h2>
		{#each rows as row, index (row.key)}
			{@const locked = isLocked(row)}
			<Card>
				{#snippet head()}
					<b class="name">{row.name}</b>
					{#if !locked}
						<IconButton
							icon="trash"
							size="lg"
							label="Quitar"
							onclick={() => rows.splice(index, 1)}
						/>
					{/if}
				{/snippet}
				{#if locked}
					<p class="locked">
						<Icon name="lock" />
						<span>
							{row.qty} × {INCIDENT_OUTCOME_LABELS[row.outcome!]} · Responsable:
							{RESPONSIBLE_PARTY_LABELS[row.party]}. Solo un Gerente o Administrador la cambia.
						</span>
					</p>
				{:else}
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
							max={row.orderQty}
							bind:value={row.qty}
						/>
						<Button
							variant="outlined"
							inline
							type="button"
							aria-label="Más"
							disabled={row.qty >= row.orderQty}
							onclick={() => (row.qty += 1)}>+</Button
						>
						<span class="meta">de {row.orderQty} en el pedido</span>
					</div>
					<fieldset class="group">
						<legend>Resultado</legend>
						<div class="chip-row">
							{#each OUTCOMES as outcome (outcome)}
								<Chip
									type="radio"
									name="outcome-{row.key}"
									label={INCIDENT_OUTCOME_LABELS[outcome]}
									checked={outcome === row.outcome}
									onchange={() => (row.outcome = outcome)}
								/>
							{/each}
						</div>
						{#if row.outcome}
							<p class="meta">{INCIDENT_OUTCOME_LINES[row.outcome]}</p>
						{/if}
					</fieldset>
					<fieldset class="group">
						<legend>Responsable</legend>
						{#if canSetResponsible}
							<div class="chip-row">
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
							<p class="meta">
								{RESPONSIBLE_PARTY_LABELS[row.party]} · Lo define Ventas, un Gerente o Administrador.
							</p>
						{/if}
					</fieldset>
				{/if}
			</Card>
		{/each}

		<ProductPicker
			products={data.lines}
			namesOnly
			triggerLabel="Agregar producto del pedido"
			onpick={add}
		/>

		<Field label="Descripción" id="description" hint="Obligatoria.">
			<Textarea id="description" name="description" required bind:value={description} />
		</Field>

		{#if data.older.length}
			<h2 class="section-title">Novedades anteriores</h2>
			{#each data.older as older (older.id)}
				<Card>
					{#snippet head()}
						<b class="name">{older.description}</b>
					{/snippet}
					<ul class="older">
						{#each older.items as item (item.product_id + item.outcome + item.qty)}
							<li>{item.qty} × {item.name} · {INCIDENT_OUTCOME_LABELS[item.outcome]}</li>
						{/each}
					</ul>
					<p class="meta">Responsable: {RESPONSIBLE_PARTY_LABELS[older.responsibleParty]}</p>
				</Card>
			{/each}
		{/if}

		<div class="screen__action">
			<Button href="/despachos/{data.order.id}" variant="outlined">Cancelar</Button>
			<Button type="button" onclick={() => (isConfirmOpen = true)}>Guardar</Button>
		</div>
	</div>
</Screen>

<Modal
	bind:open={isConfirmOpen}
	title="¿Guardar la novedad del pedido #{data.order.id}?"
	body={0 < subtracting.length
		? 'Cambia el inventario. Descuenta:'
		: 'El inventario no cambia: todo es recuperable.'}
>
	<ul class="confirm__items">
		{#each subtracting as row (row.key)}
			<li>{row.qty} × {row.name} · {INCIDENT_OUTCOME_LABELS[row.outcome!]}</li>
		{/each}
	</ul>
	{#each recoverable as row (row.key)}
		<p class="confirm__text">{row.qty} × {row.name} · Recuperable: no descuenta.</p>
	{/each}
	<p class="confirm__text">Las filas que quites vuelven al inventario.</p>
	{#snippet actions()}
		<Button type="button" variant="outlined" onclick={() => (isConfirmOpen = false)}>Cancelar</Button>
		<Button type="button" size="md" onclick={save}>Guardar</Button>
	{/snippet}
</Modal>

<style>
	p {
		margin: 0;
	}

	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		max-width: 640px;
		margin-inline: auto;
	}

	.proto {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		padding: var(--space-4);
		font-size: var(--text-label);
		background: var(--surface-highlight);
	}

	.name {
		font-size: var(--text-base);
	}

	.group {
		padding: 0;
		margin: 0 0 var(--space-6);
		border: 0;
	}

	.group legend {
		padding: 0;
		margin-bottom: var(--space-3);
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
	}

	.group .meta {
		margin-top: var(--space-3);
	}

	.locked {
		display: flex;
		gap: var(--space-4);
		align-items: flex-start;
		font: var(--type-body);
	}

	.older {
		padding-left: var(--space-9);
		margin: 0 0 var(--space-3);
	}

	.stepper {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		margin: var(--space-3) 0 var(--space-6);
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

	.confirm__items {
		padding-left: var(--space-9);
		margin: 0;
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		line-height: 1.5;
	}

	.confirm__text {
		margin-top: var(--space-4);
		font: var(--type-body);
	}
</style>
