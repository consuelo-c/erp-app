<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { INCIDENT_OUTCOME_LABELS, RESPONSIBLE_PARTY_LABELS } from '#lib/labels.ts';
	import type { Incident } from '#lib/server/services/incidents.ts';

	interface Props {
		incidents: Incident[];
		reportHref: string | null;
	}

	let { incidents, reportHref }: Props = $props();

	const current = $derived(incidents.find((each) => 'ACTIVE' === each.status) ?? null);
	const items = $derived(current?.items ?? []);
	const units = $derived(items.reduce((sum, item) => sum + item.qty, 0));
	const unitsLabel = $derived(`${units} ${1 === units ? 'unidad' : 'unidades'}`);
</script>

{#if current && 0 < items.length}
	<h2 class="section-title" id="novedades">Novedades ({unitsLabel})</h2>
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
			{#each items as item, index (index)}
				<tr>
					<td>{item.name}</td>
					<td class="novedades__num">{item.qty}</td>
					<td>{INCIDENT_OUTCOME_LABELS[item.outcome]}</td>
					<td class:novedades__pending={'UNDETERMINED' === item.responsible}>
						{RESPONSIBLE_PARTY_LABELS[item.responsible]}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<p class="novedades__label">Descripción</p>
	<p class="novedades__description">{current.description}</p>

	{#if reportHref}
		<div class="novedades__action">
			<Button variant="outlined" href={reportHref}>Reporte de novedad</Button>
		</div>
	{/if}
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

	.novedades th.novedades__num,
	.novedades__num {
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

	@media (width <= 639px) {
		.novedades th,
		.novedades td {
			padding: var(--space-3);
		}
	}
</style>
