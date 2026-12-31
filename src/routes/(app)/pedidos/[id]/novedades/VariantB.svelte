<!-- PROTOTYPE (#1378): variant B, editable table. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { tick } from 'svelte';
	import { INCIDENT_OUTCOME_LABELS, RESPONSIBLE_PARTY_LABELS } from '#lib/labels.ts';
	import ProductPicker from '../../ProductPicker.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const OUTCOME_LABELS = { ...INCIDENT_OUTCOME_LABELS, DIRTY: 'Sucio' };
	type Outcome = keyof typeof OUTCOME_LABELS;
	type Party = keyof typeof RESPONSIBLE_PARTY_LABELS;
	type Row = {
		key: number;
		productId: number;
		name: string;
		qty: number | null;
		outcome: Outcome | null;
		party: Party;
		isLocked: boolean;
	};

	const OUTCOMES = Object.keys(OUTCOME_LABELS) as Outcome[];
	const PARTIES = Object.keys(RESPONSIBLE_PARTY_LABELS) as Party[];
	const SUBTRACTING: Outcome[] = ['LOST', 'UNRECOVERABLE'];

	let nextKey = 0;
	function seedRows(): Row[] {
		if (data.current) {
			const party = data.current.responsibleParty as Party;
			return data.current.items.map((item) => ({
				key: nextKey++,
				productId: item.product_id,
				name: item.name,
				qty: item.qty,
				outcome: item.outcome as Outcome | null,
				party,
				isLocked: 'UNDETERMINED' !== party
			}));
		}
		const outcomes: Outcome[] = ['LOST', 'RECOVERABLE'];
		const parties: Party[] = ['CLIENT', 'UNDETERMINED'];
		return data.lines.slice(0, 2).map((line, index) => ({
			key: nextKey++,
			productId: line.id,
			name: line.name,
			qty: 1,
			outcome: outcomes[index],
			party: parties[index],
			isLocked: 0 === index
		}));
	}

	let canSetResponsible = $state(false);
	let rows = $state<Row[]>(seedRows());
	let description = $state(data.current?.description ?? '');
	let isConfirmOpen = $state(false);
	let isSaved = $state(false);

	function isReadOnly(row: Row): boolean {
		return row.isLocked && !canSetResponsible;
	}

	async function pick(product: { id: number; name: string }) {
		const key = nextKey++;
		rows.push({
			key,
			productId: product.id,
			name: product.name,
			qty: 1,
			outcome: null,
			party: 'UNDETERMINED',
			isLocked: false
		});
		await tick();
		const qty = document.getElementById(`qty-${key}`) as HTMLInputElement | null;
		qty?.focus();
		qty?.select();
	}

	const subtracting = $derived(rows.filter((row) => SUBTRACTING.includes(row.outcome as Outcome)));
	const recoverable = $derived(rows.filter((row) => 'RECOVERABLE' === row.outcome));
	const dirty = $derived(rows.filter((row) => 'DIRTY' === row.outcome));

	function save() {
		isConfirmOpen = false;
		isSaved = true;
		for (const row of rows) {
			row.isLocked = 'UNDETERMINED' !== row.party;
		}
	}
</script>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Novedades" backHref="/despachos/{data.order.id}" />
	{/snippet}

	<label class="proto">
		<input type="checkbox" bind:checked={canSetResponsible} />
		Prototipo: ver como {canSetResponsible ? 'Gerente' : 'Bodega'}
	</label>
	<p class="meta">Pedido #{data.order.id} · {data.order.clientName}</p>
	{#if isSaved}
		<Notice tone="success">Novedad guardada (prototipo)</Notice>
	{/if}
	{#if !data.current}
		<p class="note">Prototipo: sin novedad guardada, se muestran dos filas de ejemplo.</p>
	{/if}

	<h2 class="section-title">Productos</h2>
	<table class="table">
		<thead>
			<tr>
				<th>Producto</th>
				<th class="col-qty">Cantidad</th>
				<th>Resultado</th>
				<th>Responsable</th>
				<th class="col-remove"><span class="visually-hidden">Quitar</span></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as row, index (row.key)}
				<tr>
					<td class="cell-name">{row.name}</td>
					<td class="cell-qty">
						<label class="cell-label" for="qty-{row.key}">Cantidad</label>
						<Input
							id="qty-{row.key}"
							type="number"
							inputmode="numeric"
							min="1"
							aria-label="Cantidad de {row.name}"
							readonly={isReadOnly(row)}
							bind:value={row.qty}
						/>
					</td>
					<td class="cell-outcome">
						<span class="cell-label" aria-hidden="true">Resultado</span>
						<Select
							aria-label="Resultado de {row.name}"
							disabled={isReadOnly(row)}
							bind:value={row.outcome}
						>
							<option value={null}>Elegir…</option>
							{#each OUTCOMES as outcome (outcome)}
								<option value={outcome}>{OUTCOME_LABELS[outcome]}</option>
							{/each}
						</Select>
					</td>
					<td class="cell-party">
						<span class="cell-label" aria-hidden="true">Responsable</span>
						{#if row.isLocked && !canSetResponsible}
							<span class="locked">
								<Icon name="lock" />
								{RESPONSIBLE_PARTY_LABELS[row.party]}
							</span>
						{:else}
							<Select
								aria-label="Responsable de {row.name}"
								disabled={!canSetResponsible}
								bind:value={row.party}
							>
								{#each PARTIES as party (party)}
									<option value={party}>{RESPONSIBLE_PARTY_LABELS[party]}</option>
								{/each}
							</Select>
						{/if}
					</td>
					<td class="cell-remove">
						{#if !isReadOnly(row)}
							<IconButton
								icon="trash"
								label="Quitar {row.name}"
								onclick={() => rows.splice(index, 1)}
							/>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
	{#if 0 === rows.length}
		<p class="meta empty">Sin productos reportados.</p>
	{/if}
	<ProductPicker
		products={data.lines}
		namesOnly
		triggerLabel="Agregar producto del pedido"
		onpick={pick}
	/>

	<div class="description">
		<label class="description__label" for="novedad-description">Descripción</label>
		<Textarea id="novedad-description" required bind:value={description} />
	</div>

	<div class="screen__action">
		<Button href="/despachos/{data.order.id}" variant="outlined">Cancelar</Button>
		<Button type="button" onclick={() => (isConfirmOpen = true)}>Guardar novedad</Button>
	</div>

	{#if data.older.length}
		<h2 class="section-title">Novedades anteriores</h2>
		{#each data.older as incident (incident.id)}
			<div class="older">
				<p>{incident.description}</p>
				<ul class="meta">
					{#each incident.items as item (item.product_id)}
						<li>
							{item.qty} × {item.name}{item.outcome ? ` · ${OUTCOME_LABELS[item.outcome]}` : ''}
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	{/if}
</Screen>

<Modal
	bind:open={isConfirmOpen}
	title="¿Guardar la novedad del pedido #{data.order.id}?"
	body={0 < subtracting.length
		? 'Descuenta del inventario:'
		: 'El inventario no cambia: todo es recuperable.'}
>
	<ul class="confirm__items">
		{#each subtracting as row (row.key)}
			<li>{row.qty} × {row.name} · {OUTCOME_LABELS[row.outcome!]}</li>
		{/each}
	</ul>
	{#each recoverable as row (row.key)}
		<p class="confirm__text">{row.qty} × {row.name} · Recuperable: no descuenta.</p>
	{/each}
	{#each dirty as row (row.key)}
		<p class="confirm__text">{row.qty} × {row.name} · Sucio: no descuenta; queda para cobrar el lavado.</p>
	{/each}
	<p class="confirm__text">Las filas quitadas devuelven su cantidad al inventario.</p>
	{#snippet actions()}
		<Button type="button" variant="outlined" onclick={() => (isConfirmOpen = false)}>
			Cancelar
		</Button>
		<Button type="button" size="md" onclick={save}>Guardar</Button>
	{/snippet}
</Modal>

<style>
	p {
		margin: 0;
	}

	.proto {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		padding: var(--space-3) var(--space-5);
		margin-bottom: var(--space-5);
		font-size: var(--text-label);
		background: var(--surface-subtle);
		border: var(--border-w-hair) dashed var(--border-strong);
	}

	.table {
		width: 100%;
		margin-bottom: var(--space-5);
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		background: var(--surface-subtle);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table :global(.input),
	.table :global(.select) {
		padding: var(--space-5) var(--space-6);
	}

	.col-qty {
		width: 110px;
	}

	.col-remove {
		width: 44px;
	}

	.locked {
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		font-weight: var(--weight-semibold);
	}

	.empty,
	.older {
		padding: var(--space-5) 0;
	}

	.older {
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.description {
		margin-top: var(--space-9);
	}

	.description__label {
		display: block;
		margin-bottom: var(--space-3);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.confirm__items {
		padding-left: var(--space-9);
		margin: 0;
		font-weight: var(--weight-semibold);
	}

	.confirm__text {
		margin-top: var(--space-4);
		font: var(--type-body);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	.cell-label {
		display: none;
	}

	@media (max-width: 639px) {
		.table thead {
			display: none;
		}

		.table,
		.table tbody {
			display: block;
		}

		.table tr {
			display: grid;
			grid-template-areas:
				'name remove'
				'qty qty'
				'outcome party';
			grid-template-columns: 1fr 1fr;
			gap: var(--space-5);
			padding: var(--space-6) var(--space-6) var(--space-7);
			margin-bottom: var(--space-5);
			background: var(--surface-card);
			border: var(--border-w-hair) solid var(--border-default);
			border-radius: 8px;
		}

		.table td {
			min-width: 0;
			padding: 0;
			border: 0;
		}

		.cell-label {
			display: block;
			margin-bottom: var(--space-2);
			font: var(--type-label);
			color: var(--text-secondary);
		}

		.cell-name {
			grid-area: name;
			align-self: center;
			font-size: var(--text-base);
			font-weight: var(--weight-bold);
		}

		.cell-remove {
			grid-area: remove;
			justify-self: end;
		}

		.cell-qty {
			grid-area: qty;
		}

		.cell-outcome {
			grid-area: outcome;
		}

		.cell-party {
			grid-area: party;
		}

		.table :global(.input),
		.table :global(.select) {
			box-sizing: border-box;
			width: 100%;
			min-height: var(--tap-min);
		}

		.cell-qty :global(.input) {
			width: 120px;
		}
	}
</style>
