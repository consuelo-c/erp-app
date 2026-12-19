<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import { formatLongDay, formatShortDay } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import { DEDUCTION_LABELS, EARNING_LABELS } from '#lib/labels.ts';
	import type { Draft, Payment, PayrollWeek } from '#lib/server/services/payroll.ts';

	interface Props {
		week: PayrollWeek;
		draft: Draft;
		payment: Payment;
		isRegistered: boolean;
	}

	let { week, draft, payment, isRegistered }: Props = $props();

	const formatQuantity = (qty: number) => String(Math.round(qty * 100) / 100);
	const isCorrected = (qty: number | null, derivedQty: number | null) =>
		null !== derivedQty && qty !== derivedQty;
	const isContribution = (concept: string) => 'PENSION' === concept || 'HEALTH' === concept;
</script>

{#if isRegistered}
	<Notice tone="success">Pago registrado</Notice>
{/if}

<Notice tone="success">
	Pagada el {formatLongDay(payment.movementDate)} por {payment.recordedBy}. Esta liquidación está
	cerrada; para corregirla, «Anular pago».
</Notice>

<ul class="detail-list paid__facts">
	<li>
		<span>Empleado</span>
		<span>
			{payment.employeeName}{payment.employeePosition ? ` — ${payment.employeePosition}` : ''}
		</span>
	</li>
	<li><span>Semana</span><span>{draft.weekNumber}</span></li>
	<li>
		<span>Periodo salarial</span>
		<span>{formatShortDay(week.periodStart)} – {formatLongDay(week.periodEnd)}</span>
	</li>
	<li>
		<span>Horas extras que paga</span>
		<span>{formatShortDay(week.extraHours.start)} – {formatShortDay(week.extraHours.end)}</span>
	</li>
	<li><span>Fecha de pago</span><span>{formatLongDay(draft.paymentDate)}</span></li>
</ul>

<table class="table">
	<thead>
		<tr><th>DEVENGADOS</th><th class="num">Cant.</th><th class="num">Valor</th></tr>
	</thead>
	<tbody>
		{#each draft.earnings as line (line.concept)}
			<tr>
				<td>
					{EARNING_LABELS[line.concept]}
					{#if isCorrected(line.qty, line.derivedQty)}
						<div class="meta">calculado: {formatQuantity(line.derivedQty ?? 0)} h</div>
					{/if}
				</td>
				<td class="num">
					{#if null === line.qty}—{:else}{formatQuantity(line.qty)}
						{null === line.derivedQty ? 'd' : 'h'}{/if}
				</td>
				<td class="num">{formatPesos(line.amount)}</td>
			</tr>
		{/each}
	</tbody>
	<tfoot>
		<tr>
			<td colspan="2">Total devengado</td>
			<td class="num">{formatPesos(draft.totalEarnings)}</td>
		</tr>
	</tfoot>
</table>

<table class="table">
	<thead>
		<tr><th>DEDUCCIONES</th><th class="num">Cant.</th><th class="num">Valor</th></tr>
	</thead>
	<tbody>
		{#each draft.deductions as line (line.concept)}
			<tr>
				{#if isContribution(line.concept)}
					<td>{DEDUCTION_LABELS[line.concept]}</td>
					<td class="num">
						{'PENSION' === line.concept
							? draft.parameters.PAYROLL_PENSION_RATE
							: draft.parameters.PAYROLL_HEALTH_RATE} %
					</td>
				{:else}
					<td colspan="2">
						{DEDUCTION_LABELS[line.concept]}
						{#if line.description}<div class="meta">{line.description}</div>{/if}
					</td>
				{/if}
				<td class="num">{formatPesos(line.amount)}</td>
			</tr>
		{/each}
	</tbody>
	<tfoot>
		<tr>
			<td colspan="2">Total deducciones</td>
			<td class="num">{formatPesos(draft.totalDeductions)}</td>
		</tr>
	</tfoot>
</table>

<div class="summary-row summary-row--net">
	<span>Neto a pagar</span><span>{formatPesos(draft.netPay)}</span>
</div>

<style>
	.paid__facts {
		margin-top: var(--space-8);
	}

	.table {
		width: 100%;
		margin-top: var(--space-12);
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table tfoot td {
		font-weight: var(--weight-bold);
		border-top: var(--border-w-strong) solid var(--border-strong);
		border-bottom: 0;
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
		white-space: nowrap;
	}

	.summary-row--net {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		padding: var(--space-10) var(--space-12);
		margin-top: var(--space-12);
		font-weight: var(--weight-semibold);
		line-height: 1.2;
		color: var(--text-body);
		background: var(--surface-highlight);
		border: var(--border-w-strong) solid var(--brand-yellow);
		border-radius: var(--radius-net);
	}

	.summary-row--net > :last-child {
		font: var(--type-net);
	}
</style>
