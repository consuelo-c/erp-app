<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import ClockField from '#lib/components/ClockField.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import PunchTile from '#lib/components/PunchTile.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatClockTime, formatDayRange, formatLongDay, toDialTime } from '#lib/datetime.ts';
	import { PUNCH_LABELS } from '#lib/labels.ts';
	import type { Punch, TimesheetDay } from '#lib/server/services/timesheets.ts';
	import type { SubmitFunction } from '@sveltejs/kit';

	interface Props {
		day: TimesheetDay;
		isToday: boolean;
		employeeName?: string;
		employeeId?: number;
		form?: { message?: string; errors?: Record<string, string> } | null;
	}

	let { day, isToday, employeeName, employeeId, form }: Props = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const punches = Object.keys(PUNCH_LABELS) as Punch[];
	const formId = $props.id();
	const clearFormId = `${formId}-clear`;
	const USUAL_TIMES: Record<Punch, string> = {
		morningIn: '08:00',
		morningOut: '12:00',
		afternoonIn: '14:00',
		afternoonOut: '17:00'
	};

	let selected = $state<Punch | null>(null);
	let isClearing = $state(false);
	let hour = $state('');
	let minute = $state('');
	let period = $state<'am' | 'pm'>('am');

	const hasPunches = $derived(Object.values(day.punches).some((time) => null !== time));
	const current = $derived(null === selected ? null : day.punches[selected]);
	const placeholder = $derived(null === selected ? null : toDialTime(USUAL_TIMES[selected]));
	const title = $derived(
		null === selected
			? ''
			: `${current ? 'Corregir' : 'Marcar'} ${PUNCH_LABELS[selected].toLowerCase()}`
	);
	const body = $derived(
		`${formatLongDay(day.workDate).toLowerCase()}${current ? ` · marcada a las ${formatClockTime(current)}` : ''}`
	);

	function open(punch: Punch) {
		selected = punch;
		({ hour, minute, period } = toDialTime(day.punches[punch] ?? USUAL_TIMES[punch]));
	}

	function closeUnless(isOpen: boolean) {
		if (!isOpen) {
			selected = null;
		}
	}

	const closeOnSave: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update({ reset: false });
			if ('success' === result.type) {
				selected = null;
				isClearing = false;
			}
		};
	};
</script>

{#if employeeName}
	<p class="meta">{employeeName}</p>
{/if}
<h2 class="day-punches__date">{formatLongDay(day.workDate)}</h2>

{#if !day.isEmployed}
	<p class="note">Ese día no hace parte de ningún período laboral.</p>
{:else if day.paidPeriod}
	<p class="note">
		Pagado en la nómina del {formatDayRange(day.paidPeriod.start, day.paidPeriod.end)}: ya no se
		puede cambiar.
	</p>
{:else}
	<div class="punch-grid">
		{#each punches as punch (punch)}
			{@const value = day.punches[punch]}
			<PunchTile
				label={PUNCH_LABELS[punch]}
				time={value && formatClockTime(value)}
				pendingText={isToday ? 'Marcar' : 'Agregar'}
				aria-expanded={punch === selected}
				onclick={() => open(punch)}
			/>
		{/each}
	</div>
	<p class="note">
		{isToday
			? 'Toca «Marcar» para ingresar la hora, o una marca hecha para corregirla.'
			: 'Toca una marca para agregar la hora.'}
	</p>

	{#if hasPunches}
		<div class="screen__action">
			<Button type="button" variant="secondary" onclick={() => (isClearing = true)}>
				Borrar marcas del día
			</Button>
		</div>
	{/if}

	<Modal
		bind:open={isClearing}
		title="¿Borrar las marcas del {formatLongDay(day.workDate).toLowerCase()}?"
		body="Las cuatro marcas quedan vacías. Puedes volver a marcarlas."
	>
		<form
			id={clearFormId}
			method="POST"
			action="?/borrar"
			novalidate
			use:enhance={withBannerScroll(closeOnSave)}
		>
			<FormBanner message={errors.banner} />
			<input type="hidden" name="work_date" value={day.workDate} />
			{#if undefined !== employeeId}
				<input type="hidden" name="employee_id" value={employeeId} />
			{/if}
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isClearing = false)}>
				Cancelar
			</Button>
			<Button type="submit" form={clearFormId} size="md">Borrar</Button>
		{/snippet}
	</Modal>

	<Modal bind:open={() => null !== selected, closeUnless} {title} {body}>
		<form
			id={formId}
			method="POST"
			action="?/marcar"
			novalidate
			use:enhance={withBannerScroll(closeOnSave)}
		>
			<FormBanner message={errors.banner} />
			<input type="hidden" name="work_date" value={day.workDate} />
			<input type="hidden" name="punch" value={selected} />
			{#if undefined !== employeeId}
				<input type="hidden" name="employee_id" value={employeeId} />
			{/if}
			<ClockField
				legend="Hora"
				{placeholder}
				error={errors.of('hour') ?? errors.of('minute') ?? errors.of('period')}
				bind:hour
				bind:minute
				bind:period
			/>
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (selected = null)}>Cancelar</Button>
			<Button type="submit" form={formId} size="md">Guardar</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.day-punches__date {
		margin: var(--space-1) 0 var(--space-7);
		font: var(--weight-bold) var(--text-2xl) / 1.25 var(--font-sans);
	}

	.punch-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--control-gap);
		margin-bottom: var(--space-4);
	}
</style>
