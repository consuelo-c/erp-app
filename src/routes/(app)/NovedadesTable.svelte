<!-- PROTOTYPE (#1378): read-only novedad table for the order detail (Despacho and Pedido). -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { INCIDENT_OUTCOME_LABELS, RESPONSIBLE_PARTY_LABELS } from '#lib/labels.ts';
	import { rentedLines } from '#lib/orders.ts';
	import type { Incident } from '#lib/server/services/incidents.ts';
	import type { OrderDetail } from '#lib/server/services/orders.ts';

	interface Props {
		order: OrderDetail;
		incidents: Incident[];
		canReport: boolean;
	}

	let { order, incidents, canReport }: Props = $props();

	const OUTCOME_LABELS: Record<string, string> = { ...INCIDENT_OUTCOME_LABELS, DIRTY: 'Sucio' };
	const PARTY_LABELS: Record<string, string> = RESPONSIBLE_PARTY_LABELS;

	const current = $derived(incidents.find((each) => 'ACTIVE' === each.status) ?? null);
	const isSample = $derived(null === current);
	const sampleLines = $derived(rentedLines(order.items).slice(0, 3));
	const rows = $derived(
		current
			? current.items.map((item) => ({
					name: item.name,
					qty: item.qty,
					outcome: item.outcome as string,
					party: current.responsibleParty as string
				}))
			: sampleLines.map((line, index) => ({
					name: line.name,
					qty: [4, 2, 6][index],
					outcome: ['LOST', 'UNRECOVERABLE', 'DIRTY'][index],
					party: ['CLIENT', 'UNDETERMINED', 'CLIENT'][index]
				}))
	);
	const description = $derived(
		current?.description ?? 'Faltaron tenedores al recoger; los manteles volvieron con vino.'
	);
	const units = $derived(rows.reduce((sum, row) => sum + row.qty, 0));
</script>

<h2 class="section-title" id="novedades">Novedades ({units} unidades)</h2>
{#if isSample}
	<p class="note">Prototipo: este pedido no tiene novedad; las filas son de ejemplo.</p>
{/if}

<table class="novedades">
	<thead>
		<tr>
			<th>Producto</th>
			<th class="novedades__num">Cant.</th>
			<th>Resultado</th>
			<th>Responsable</th>
		</tr>
	</thead>
	<tbody>
		{#each rows as row, index (index)}
			<tr>
				<td>{row.name}</td>
				<td class="novedades__num">{row.qty}</td>
				<td>{OUTCOME_LABELS[row.outcome]}</td>
				<td class:novedades__pending={'UNDETERMINED' === row.party}>{PARTY_LABELS[row.party]}</td>
			</tr>
		{/each}
	</tbody>
</table>

<p class="novedades__label">Descripción</p>
<p class="novedades__description">{description}</p>

{#if canReport}
	<div class="novedades__action">
		<Button variant="outlined" href="/pedidos/{order.id}/novedades?variant=B">
			Reporte de novedad
		</Button>
	</div>
{/if}

<style>
	p {
		margin: 0;
	}

	.novedades {
		width: 100%;
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.novedades th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		background: var(--surface-subtle);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.novedades td {
		padding: var(--space-4);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.novedades__num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.novedades th.novedades__num {
		text-align: right;
	}

	.novedades__pending {
		font-weight: var(--weight-semibold);
		color: var(--message-warning-fg, inherit);
	}

	.novedades__label {
		margin-top: var(--space-6);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.novedades__description {
		margin: var(--space-1) 0 var(--space-5);
		font-size: var(--text-base);
		line-height: 1.4;
	}

	.novedades__action {
		display: flex;
		justify-content: flex-end;
	}

	@media (max-width: 639px) {
		.novedades th,
		.novedades td {
			padding: var(--space-3);
		}
	}
</style>
