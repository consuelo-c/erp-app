<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { withVolver } from '#lib/navigation.ts';
	import ActionMenu from '#lib/components/ActionMenu.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import WeekPicker from '#lib/components/WeekPicker.svelte';
	import { addDays, formatLongDay, formatShortDay, getWeekStart } from '#lib/datetime.ts';
	import {
		createFormErrors,
		createMessageErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatQuantity, formatInteger, formatPesos } from '#lib/format.ts';
	import { DEDUCTION_LABELS, EARNING_LABELS, PAYROLL_STATUS_LABELS } from '#lib/labels.ts';
	import {
		calculateSettlement,
		parsePesos,
		parseQuantity,
		roundToMinute,
		type SettlementInput
	} from '#lib/payroll.ts';
	import type {
		DeductionRow,
		Draft,
		EarningRow,
		PayrollWeek
	} from '#lib/server/services/payroll.ts';
	import type { SubmitFunction } from '$app/forms';
	import NoteThread from '../NoteThread.svelte';
	import PaidSettlement from './PaidSettlement.svelte';
	import type { ActionData } from './nueva/$types';

	let {
		data,
		form
	}: {
		data: { today: string; week: PayrollWeek; employeeId: string; isPaymentRegistered?: boolean };
		form: ActionData;
	} = $props();

	const week = $derived(data.week);
	const draft = $derived(data.week.draft);

	let entered = $derived.by((): FormData | null => {
		void data.week;
		return null;
	});
	const isRecalculated = $derived(null !== entered && 'DRAFT' === draft?.status);
	const shown = $derived(isRecalculated ? recalculate(draft!, entered!) : draft);

	function readEntered(saved: Draft, form: FormData): SettlementInput {
		const text = (name: string) => String(form.get(name) ?? '');
		const quantityOf = ({ concept, derivedQty }: EarningRow) => {
			const qty = Math.max(0, parseQuantity(text(concept)) || 0);
			return null === derivedQty ? qty : roundToMinute(qty);
		};
		const quantities = Object.fromEntries(
			saved.earnings
				.filter(({ qty }) => null !== qty)
				.map((line) => [line.concept, quantityOf(line)])
		) as SettlementInput['quantities'];
		return {
			monthlySalary: saved.monthlySalary,
			quantities,
			nonSalaryBonus: parsePesos(text('NON_SALARY_BONUS')),
			loans: parsePesos(text('LOANS')),
			other: parsePesos(text('OTHER'))
		};
	}

	function recalculate(saved: Draft, form: FormData): Draft {
		const settlement = calculateSettlement(readEntered(saved, form), saved.parameters);
		const find = <Line extends { concept: string }>(lines: Line[], concept: string) =>
			lines.find((line) => concept === line.concept)!;
		return {
			...saved,
			earnings: saved.earnings.map((line) => {
				const { qty, amount } = find(settlement.earnings, line.concept);
				return { ...line, qty: qty ?? null, amount };
			}),
			deductions: saved.deductions.map((line) => ({
				...line,
				amount: find(settlement.deductions, line.concept).amount
			})),
			totalEarnings: settlement.totalEarnings,
			totalDeductions: settlement.totalDeductions,
			netPay: settlement.netPay
		};
	}

	function weekHref(periodStart: string): string {
		return resolve('/(app)/nomina/nueva/[empleado]/[semana]', {
			empleado: data.employeeId,
			semana: periodStart
		});
	}

	async function choose(empleado: string): Promise<void> {
		await goto(
			resolve('/(app)/nomina/nueva/[empleado]/[semana]', { empleado, semana: week.periodStart })
		);
	}

	function receiptHref(runId: number): string {
		return resolve('/(app)/nomina/[id]/comprobante', { id: String(runId) });
	}

	const typed = (name: string, saved: string) => String(form?.values?.[name] ?? saved);
	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
	const annul = createMessageErrors('reason', 'annulMessage', () => form?.annulMessage);

	const isCorrected = (line: EarningRow) =>
		null !== line.derivedQty && line.qty !== line.derivedQty;
	const isContribution = (line: DeductionRow) =>
		'PENSION' === line.concept || 'HEALTH' === line.concept;
	const formatTypedPesos = (amount: number) => (0 === amount ? '' : formatInteger(amount));

	const proposalHint = $derived(
		null === draft?.previousWeekNumber
			? 'Semana propuesta: 1, la primera del año.'
			: `Semana propuesta: la anterior (${draft?.previousWeekNumber}) + 1.`
	);

	let isAddNoteOpen = $state(false);
	let isAnnulOpen = $state(false);
	let annulReason = $state('');
	const paymentMovementId = $derived(draft?.payment?.movementId ?? null);
	const hasRun = $derived(null !== (draft?.runId ?? null));

	const closeAnnul: SubmitFunction = () => {
		return async ({ result, update }) => {
			if ('success' === result.type) {
				isAnnulOpen = false;
				annulReason = '';
			}
			await update({ reset: false });
		};
	};

	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
		};
	};
</script>

<svelte:head>
	<title>Liquidación semanal · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Nómina">
			{#snippet actions()}
				<ActionMenu
					actions={[
						draft?.payment && null !== draft.runId
							? {
									label: 'Imprimir comprobante',
									icon: 'printer',
									group: 'view',
									href: receiptHref(draft.runId)
								}
							: false,
						null !== paymentMovementId
							? {
									label: 'Ver movimiento en Caja',
									icon: 'external-link',
									group: 'view',
									href: withVolver(
										resolve('/(app)/caja/[id]', { id: String(paymentMovementId) }),
										page.url
									)
								}
							: false,
						hasRun && {
							label: 'Historial',
							icon: 'file',
							group: 'view',
							href: resolve('/(app)/nomina/[id]/historial', { id: String(draft?.runId) })
						},
						hasRun && {
							label: 'Agregar nota',
							icon: 'sticky-note',
							group: 'notes',
							onclick: () => (isAddNoteOpen = true)
						},
						null !== paymentMovementId && {
							label: 'Anular pago',
							icon: 'ban',
							group: 'danger',
							onclick: () => {
								annul.reset();
								isAnnulOpen = true;
							}
						}
					]}
				/>
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<UnsavedChangesGuard form="settlement" />

	{#if draft}
		<div class="payroll__selector">
			<Field label="Empleado" id="empleado">
				<Select
					id="empleado"
					value={String(draft.employeeId)}
					onchange={(event) => choose(event.currentTarget.value)}
				>
					{#each week.employees as employee (employee.id)}
						<option value={String(employee.id)}>{employee.fullName} — {employee.position}</option>
					{/each}
				</Select>
			</Field>
		</div>
	{/if}

	<div class="payroll__week-picker">
		<WeekPicker
			title="Periodo salarial"
			range="{formatShortDay(week.periodStart)} – {formatLongDay(week.periodEnd)}"
			previousHref={weekHref(addDays(week.periodStart, -7))}
			nextHref={week.periodStart < getWeekStart(data.today)
				? weekHref(addDays(week.periodStart, 7))
				: null}
		/>
	</div>
	<div class="payroll__period">
		<p class="meta">
			Horas extras que paga: {formatShortDay(week.extraHours.start)} – {formatShortDay(
				week.extraHours.end
			)}
		</p>
		{#if draft}
			<Badge tone={'PAID' === draft.status ? 'success' : undefined}>
				{PAYROLL_STATUS_LABELS[draft.status]}
			</Badge>
		{/if}
	</div>

	{#if null === draft || null === shown}
		<div class="payroll__notice">
			<Notice tone="info">Nadie trabajó en este periodo</Notice>
		</div>
	{:else if draft.payment}
		<PaidSettlement
			{week}
			{draft}
			payment={draft.payment}
			isRegistered={data.isPaymentRegistered ?? false}
		/>
	{:else}
		<form
			id="settlement"
			method="POST"
			action="?/guardar"
			novalidate
			use:enhance={withBannerScroll(keepValues)}
			oninput={(event) => (entered = new FormData(event.currentTarget))}
		>
			<FormBanner message={errors.banner} />
			{#if form?.saved}
				<div class="payroll__notice">
					<Notice tone="success">Borrador guardado con éxito</Notice>
				</div>
			{/if}
			<input type="hidden" name="employee_id" value={draft.employeeId} />
			<input type="hidden" name="period_start" value={week.periodStart} />

			<div class="payroll__layout">
				<div class="payroll__lines">
					<div class="form-stack payroll__fields">
						<div class="payroll__row">
							<div class="payroll__week">
								<Field label="Semana" id="week_number" error={errorOf('week_number')}>
									<Input
										id="week_number"
										name="week_number"
										inputmode="numeric"
										value={typed('week_number', String(draft.weekNumber))}
										aria-invalid={undefined !== errorOf('week_number')}
										required
									/>
								</Field>
							</div>
							<Field label="Fecha de pago" id="payment_date" error={errorOf('payment_date')}>
								<Input
									id="payment_date"
									name="payment_date"
									type="date"
									value={typed('payment_date', draft.paymentDate)}
									aria-invalid={undefined !== errorOf('payment_date')}
									required
								/>
							</Field>
						</div>
						{#if !draft.isSaved}
							<p class="field__hint">{proposalHint}</p>
						{/if}
					</div>

					<div class="payroll__scroll">
						<table class="table payroll__table">
							<thead>
								<tr><th>DEVENGADOS</th><th class="num">Cant.</th><th class="num">Valor</th></tr>
							</thead>
							<tbody>
								{#each draft.earnings as line, index (line.concept)}
									{@const current = shown.earnings[index]}
									{@const error = errorOf(line.concept)}
									<tr>
										<td>
											{EARNING_LABELS[line.concept]}
											{#if isCorrected(current)}
												<div class="meta">
													calculado: {formatQuantity(current.derivedQty ?? 0)} h
												</div>
											{/if}
										</td>
										{#if null === line.qty}
											<td class="num">—</td>
											<td class="num">
												<div class="payroll__amount">
													<span class="meta">$</span>
													<Input
														name={line.concept}
														inputmode="numeric"
														placeholder="0"
														aria-label="Valor"
														value={typed(line.concept, formatTypedPesos(line.amount))}
														aria-invalid={undefined !== error}
														oninput={() => errors.clear(line.concept)}
													/>
												</div>
												{#if error}<p class="field__error">{error}</p>{/if}
											</td>
										{:else}
											<td class="num">
												<div class="payroll__quantity">
													<Input
														name={line.concept}
														inputmode="decimal"
														aria-label="Cantidad"
														value={typed(line.concept, formatQuantity(line.qty))}
														aria-invalid={undefined !== error}
														oninput={() => errors.clear(line.concept)}
													/>
													<span class="meta">{null === line.derivedQty ? 'd' : 'h'}</span>
												</div>
												{#if error}<p class="field__error">{error}</p>{/if}
											</td>
											<td class="num">{formatPesos(current.amount)}</td>
										{/if}
									</tr>
								{/each}
							</tbody>
							<tfoot>
								<tr>
									<td colspan="2">Total devengado</td>
									<td class="num">{formatPesos(shown.totalEarnings)}</td>
								</tr>
							</tfoot>
						</table>
					</div>

					<div class="payroll__scroll">
						<table class="table payroll__table">
							<thead>
								<tr><th>DEDUCCIONES</th><th class="num">Cant.</th><th class="num">Valor</th></tr>
							</thead>
							<tbody>
								{#each draft.deductions as line, index (line.concept)}
									{#if isContribution(line)}
										{@const { PAYROLL_PENSION_RATE, PAYROLL_HEALTH_RATE } = shown.parameters}
										<tr>
											<td>{DEDUCTION_LABELS[line.concept]}</td>
											<td class="num">
												{'PENSION' === line.concept ? PAYROLL_PENSION_RATE : PAYROLL_HEALTH_RATE} %
											</td>
											<td class="num">{formatPesos(shown.deductions[index].amount)}</td>
										</tr>
									{:else}
										{@const name = `${line.concept}.description`}
										{@const error = errorOf(name)}
										<tr>
											<td colspan="2">
												<div class="payroll__described">
													<span class="payroll__concept">{DEDUCTION_LABELS[line.concept]}</span>
													<Input
														{name}
														aria-label="Descripción"
														placeholder={'OTHER' === line.concept
															? 'Descripción (obligatoria)'
															: 'Descripción (opcional)'}
														value={typed(name, line.description ?? '')}
														aria-invalid={undefined !== error}
														oninput={() => errors.clear(name)}
													/>
												</div>
												{#if error}<p class="field__error">{error}</p>{/if}
											</td>
											<td class="num">
												<div class="payroll__amount">
													<span class="meta">$</span>
													<Input
														name={line.concept}
														inputmode="numeric"
														placeholder="0"
														aria-label="Valor"
														value={typed(line.concept, formatTypedPesos(line.amount))}
													/>
												</div>
											</td>
										</tr>
									{/if}
								{/each}
							</tbody>
							<tfoot>
								<tr>
									<td colspan="2">Total deducciones</td>
									<td class="num">{formatPesos(shown.totalDeductions)}</td>
								</tr>
							</tfoot>
						</table>
					</div>
				</div>

				<aside class="payroll__side">
					<div class="summary-row summary-row--net">
						<span>Neto a pagar</span><span>{formatPesos(shown.netPay)}</span>
					</div>

					<div class="screen__action payroll__actions">
						<Button type="submit" variant="outlined">Guardar borrador</Button>
						<Button type="submit" name="pagar" value="1">Pagar</Button>
					</div>
					<p class="note payroll__note">Al registrar el pago la liquidación queda congelada.</p>
				</aside>
			</div>
		</form>
	{/if}

	{#if draft && hasRun}
		<NoteThread
			notes={draft.notes}
			recordId={draft.runId ?? undefined}
			bind:isAddOpen={isAddNoteOpen}
			addMessage={form?.addNoteMessage}
			changeMessage={form?.changeNoteMessage}
		/>
	{/if}
</Screen>

{#if null !== draft && null !== paymentMovementId && null !== draft.runId}
	<Modal
		bind:open={isAnnulOpen}
		title="Anular pago"
		body="Se registra el movimiento contrario en Caja y la liquidación vuelve a borrador, para corregirla y pagarla de nuevo."
	>
		<form
			id="annul"
			method="POST"
			action="?/anularPago"
			novalidate
			use:enhance={annul.submit(closeAnnul)}
		>
			<FormBanner message={annul.errors.banner} />
			<input type="hidden" name="id" value={draft.runId} />
			<Field label="Motivo" id="annul-reason" error={annul.errors.of('reason')}>
				<Textarea
					id="annul-reason"
					name="reason"
					aria-invalid={undefined !== annul.errors.of('reason')}
					oninput={() => annul.errors.clear('reason')}
					required
					bind:value={annulReason}
				/>
			</Field>
		</form>
		{#snippet actions()}
			<Button type="button" variant="outlined" onclick={() => (isAnnulOpen = false)}>Volver</Button>
			<Button type="submit" form="annul" size="md" disabled={'' === annulReason.trim()}>
				Anular pago
			</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.payroll__selector {
		margin-bottom: var(--section-gap);
	}

	@media (width <= 639px) {
		.payroll__week-picker :global(.week-picker) {
			flex-wrap: wrap;
		}

		.payroll__week-picker :global(.week-picker__range) {
			text-align: center;
			white-space: normal;
		}
	}

	.payroll__selector :global(.select) {
		font-weight: var(--weight-bold);
	}

	.payroll__notice {
		margin-block: var(--space-5);
	}

	.payroll__period {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		align-items: center;
		justify-content: space-between;
	}

	.payroll__fields {
		margin-top: var(--space-8);
	}

	@container (width >= 1024px) {
		.payroll__note {
			text-align: right;
		}
	}

	@container (width >= 1280px) {
		.payroll__layout {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 320px;
			gap: var(--space-12);
			align-items: start;
		}

		.payroll__side {
			position: sticky;
			top: 0;
		}

		.payroll__side > .summary-row--net {
			margin-top: var(--space-8);
		}

		.payroll__actions {
			flex-direction: column;
			align-items: stretch;
		}

		.payroll__actions :global(.btn) {
			max-width: none;
		}

		.payroll__note {
			text-align: left;
		}
	}

	.payroll__scroll {
		overflow-x: auto;
	}

	.payroll__row {
		display: flex;
		gap: var(--control-gap);
	}

	.payroll__week {
		flex: none;
		width: 110px;
	}

	.field__hint {
		margin: 0;
		font-size: var(--text-label);
		font-style: italic;
		color: var(--text-secondary);
	}

	.field__error {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--message-error-fg);
		text-align: left;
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
		background: var(--surface-subtle);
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

	.payroll__table :global(.input) {
		padding: var(--space-5) var(--space-6);
	}

	.payroll__quantity,
	.payroll__amount {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		justify-content: flex-end;
	}

	.payroll__quantity :global(.input) {
		width: 64px;
		text-align: right;
	}

	.payroll__amount :global(.input) {
		width: 96px;
		text-align: right;
	}

	.payroll__described {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-6);
		align-items: center;
	}

	.payroll__concept {
		flex: none;
		width: 90px;
	}

	.payroll__described :global(.input) {
		flex: 1;
		min-width: 0;
	}

	.summary-row {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		margin-top: var(--space-12);
		font-size: var(--text-base);
		color: var(--text-secondary);
	}

	.summary-row--net {
		padding: var(--space-10) var(--space-12);
		font-weight: var(--weight-semibold);
		line-height: 1.2;
		color: var(--text-body);
		background: var(--surface-highlight);
		border: var(--border-w-strong) solid var(--border-accent);
		border-radius: var(--radius-net);
	}

	.summary-row--net > :last-child {
		font: var(--type-net);
	}
</style>
