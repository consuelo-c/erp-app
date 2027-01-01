<script lang="ts">
	import { enhance } from '$app/forms';
	import { tick } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { createFormErrors, withBannerScroll } from '#lib/form-errors.svelte.ts';
	import {
		INCIDENT_OUTCOMES,
		isSubtracting,
		RESPONSIBLE_PARTIES,
		type IncidentOutcome,
		type ResponsibleParty
	} from '#lib/incident-outcomes.ts';
	import { INCIDENT_OUTCOME_LABELS, RESPONSIBLE_PARTY_LABELS } from '#lib/labels.ts';
	import ProductPicker from '../../ProductPicker.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type Row = {
		key: number;
		productId: number;
		name: string;
		qty: number | null;
		outcome: IncidentOutcome | null;
		responsible: ResponsibleParty;
		isLocked: boolean;
	};

	let nextKey = 0;

	function seedRows(): Row[] {
		return (data.current?.items ?? []).map((item) => ({
			key: nextKey++,
			productId: item.product_id,
			name: item.name,
			qty: item.qty,
			outcome: item.outcome,
			responsible: item.responsible,
			isLocked: 'UNDETERMINED' !== item.responsible
		}));
	}

	let rows = $state<Row[]>(seedRows());
	let description = $state(data.current?.description ?? '');
	let isConfirmOpen = $state(false);

	const errors = createFormErrors(() => form);
	const errorOf = errors.of;

	function isReadOnly(row: Row): boolean {
		return row.isLocked && !data.canSetResponsible;
	}

	async function pick(product: { id: number; name: string }) {
		const key = nextKey++;
		rows.push({
			key,
			productId: product.id,
			name: product.name,
			qty: 1,
			outcome: null,
			responsible: 'UNDETERMINED',
			isLocked: false
		});
		await tick();
		const qty = document.getElementById(`qty-${key}`) as HTMLInputElement | null;
		qty?.focus();
		qty?.select();
	}

	const payload = $derived(
		JSON.stringify(
			rows.map((row) => ({
				product_id: row.productId,
				qty: row.qty,
				outcome: row.outcome,
				responsible: row.responsible
			}))
		)
	);
	const subtracting = $derived(rows.filter((row) => isSubtracting(row.outcome)));
	const recoverable = $derived(rows.filter((row) => 'RECOVERABLE' === row.outcome));
	const dirty = $derived(rows.filter((row) => 'DIRTY' === row.outcome));

	function takenByProduct(
		items: { productId: number; qty: number; outcome: IncidentOutcome | null }[]
	) {
		const totals: Record<number, number> = {};
		for (const item of items.filter((each) => isSubtracting(each.outcome))) {
			totals[item.productId] = (totals[item.productId] ?? 0) + item.qty;
		}
		return totals;
	}

	const givenBack = $derived.by(() => {
		const before = takenByProduct(
			(data.current?.items ?? []).map((item) => ({
				productId: item.product_id,
				qty: item.qty,
				outcome: item.outcome
			}))
		);
		const now = takenByProduct(
			rows.map((row) => ({ productId: row.productId, qty: row.qty ?? 0, outcome: row.outcome }))
		);
		return Object.entries(before)
			.filter(([productId, qty]) => qty > (now[Number(productId)] ?? 0))
			.map(([productId, qty]) => ({
				name:
					(data.current?.items ?? []).find((item) => item.product_id === Number(productId))?.name ??
					'',
				qty: qty - (now[Number(productId)] ?? 0)
			}));
	});

	const hasConfirmLines = $derived(
		0 < subtracting.length || 0 < recoverable.length || 0 < dirty.length || 0 < givenBack.length
	);

	const confirmBody = $derived.by(() => {
		if (0 < subtracting.length) {
			return 'Descuenta del inventario:';
		}
		return hasConfirmLines
			? 'Este guardado no descuenta del inventario.'
			: 'No hay productos reportados.';
	});

	function askToConfirm() {
		isConfirmOpen = true;
	}
</script>

<svelte:head>
	<title>Novedades · Pedido #{data.order.id} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Novedades" backHref={data.volver} />
	{/snippet}

	<UnsavedChangesGuard form="incident" />

	<form
		id="incident"
		class="incident"
		method="POST"
		novalidate
		use:enhance={withBannerScroll(() => async ({ update }) => {
			await update({ reset: false });
			isConfirmOpen = false;
		})}
	>
		<FormBanner message={errors.banner} />
		<p class="meta">Pedido #{data.order.id} · {data.order.clientName}</p>

		<h2 class="section-title">Productos</h2>
		<input type="hidden" name="items" value={payload} />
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
						<td class="cell-name">
							{row.name}
							{#each ['product_id', 'qty', 'outcome'] as key (key)}
								{@const message = errorOf(`items.${index}.${key}`)}
								{#if message}
									<span class="row-error">{message}</span>
								{/if}
							{/each}
						</td>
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
								{#each INCIDENT_OUTCOMES as outcome (outcome)}
									<option value={outcome}>{INCIDENT_OUTCOME_LABELS[outcome]}</option>
								{/each}
							</Select>
						</td>
						<td class="cell-party">
							<span class="cell-label" aria-hidden="true">Responsable</span>
							{#if isReadOnly(row)}
								<span class="locked">
									<Icon name="lock" />
									{RESPONSIBLE_PARTY_LABELS[row.responsible]}
								</span>
							{:else}
								<Select
									aria-label="Responsable de {row.name}"
									disabled={!data.canSetResponsible}
									bind:value={row.responsible}
								>
									{#each RESPONSIBLE_PARTIES as party (party)}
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
		{#if errorOf('items')}
			<p class="row-error">{errorOf('items')}</p>
		{/if}

		<div class="description">
			<Field
				label="Descripción"
				id="incident_description"
				hint="Obligatoria mientras haya productos."
				error={errorOf('incident_description')}
			>
				<Textarea
					id="incident_description"
					name="incident_description"
					required
					aria-invalid={undefined !== errorOf('incident_description')}
					bind:value={description}
				/>
			</Field>
		</div>

		<div class="screen__action">
			<Button href={data.volver} variant="outlined">Cancelar</Button>
			<Button type="button" onclick={askToConfirm}>Guardar novedad</Button>
		</div>
	</form>

	{#if data.older.length}
		<h2 class="section-title">Novedades anteriores</h2>
		{#each data.older as incident (incident.id)}
			<div class="older">
				<p>{incident.description}</p>
				<ul class="meta">
					{#each incident.items as item, index (index)}
						<li>
							{item.qty} × {item.name} · {INCIDENT_OUTCOME_LABELS[item.outcome]} · {RESPONSIBLE_PARTY_LABELS[
								item.responsible
							]}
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
	body={confirmBody}
>
	<ul class="confirm__items">
		{#each subtracting as row (row.key)}
			<li>{row.qty} × {row.name} · {INCIDENT_OUTCOME_LABELS[row.outcome!]}</li>
		{/each}
	</ul>
	{#each recoverable as row (row.key)}
		<p class="confirm__text">{row.qty} × {row.name} · Recuperable: no descuenta.</p>
	{/each}
	{#each dirty as row (row.key)}
		<p class="confirm__text">
			{row.qty} × {row.name} · Sucio: no descuenta; queda para cobrar el lavado.
		</p>
	{/each}
	{#each givenBack as change (change.name)}
		<p class="confirm__text">{change.name}: vuelven {change.qty} al inventario.</p>
	{/each}
	{#snippet actions()}
		<Button type="button" variant="outlined" onclick={() => (isConfirmOpen = false)}>
			Cancelar
		</Button>
		<Button type="submit" form="incident" size="md">Guardar novedad</Button>
	{/snippet}
</Modal>

<style>
	p {
		margin: 0;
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

	.row-error {
		display: block;
		font-size: var(--text-label);
		color: var(--message-error-fg, inherit);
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

	.table :global(.input),
	.table :global(.select) {
		min-height: var(--tap-min);
	}

	@media (width <= 639px) {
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
		}

		.cell-qty :global(.input) {
			width: 120px;
		}
	}
</style>
