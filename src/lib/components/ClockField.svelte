<script lang="ts">
	import { guessPeriod, isHourComplete } from '#lib/clock-entry.ts';
	import { clearOnEdit } from '#lib/form-errors.svelte.ts';
	import Chip from './Chip.svelte';
	import Input from './Input.svelte';

	interface Props {
		legend: string;
		prefix?: string;
		hour: string;
		minute: string;
		period: 'am' | 'pm' | '';
		form?: string;
		placeholder?: { hour: string; minute: string } | null;
		error?: string;
		optional?: boolean;
	}

	let {
		legend,
		prefix = '',
		hour = $bindable(),
		minute = $bindable(),
		period = $bindable(),
		form,
		placeholder,
		error,
		optional = false
	}: Props = $props();

	const edit = clearOnEdit(() => error);

	let isPeriodChosen = $state(period !== '');
	let row: HTMLDivElement | undefined = $state();

	function minuteField(): HTMLInputElement | null {
		return row?.querySelector<HTMLInputElement>(`input[name="${prefix}minute"]`) ?? null;
	}

	function onHourInput(event: Event) {
		const typed = (event.currentTarget as HTMLInputElement).value;
		if ('' !== typed.trim() && '' === minute) {
			minute = '00';
		}
		if (!isPeriodChosen) {
			period = guessPeriod(typed) ?? '';
		}
		if (isHourComplete(typed)) {
			minuteField()?.focus();
		}
	}

	function onMinuteBlur() {
		if ('' === minute.trim() && '' !== hour.trim()) {
			minute = '00';
		}
	}

	function choosePeriod(value: 'am' | 'pm') {
		period = value;
		isPeriodChosen = true;
	}
</script>

<fieldset class="clock" oninput={edit} onchange={edit}>
	<legend class="clock__legend">{legend}</legend>
	<div class="clock__row" bind:this={row}>
		<Input
			{form}
			name="{prefix}hour"
			inputmode="numeric"
			maxlength={2}
			autocomplete="off"
			aria-label="Hora"
			aria-invalid={undefined !== error}
			placeholder={placeholder?.hour}
			required={!optional}
			oninput={onHourInput}
			bind:value={hour}
		/>
		<span class="clock__colon">:</span>
		<Input
			{form}
			name="{prefix}minute"
			inputmode="numeric"
			maxlength={2}
			autocomplete="off"
			aria-label="Minutos"
			aria-invalid={undefined !== error}
			placeholder={placeholder?.minute}
			onfocus={(event) => (event.currentTarget as HTMLInputElement).select()}
			onblur={onMinuteBlur}
			bind:value={minute}
		/>
		{#each ['am', 'pm'] as const as value (value)}
			<Chip
				type="radio"
				{form}
				name="{prefix}period"
				{value}
				label={'am' === value ? 'a.m.' : 'p.m.'}
				checked={value === period}
				onchange={() => choosePeriod(value)}
			/>
		{/each}
	</div>
	{#if error}
		<p class="clock__error">{error}</p>
	{/if}
</fieldset>

<style>
	.clock {
		min-width: 0;
		padding: 0;
		margin: 0;
		border: 0;
	}

	.clock__legend {
		padding: 0;
		margin-bottom: var(--space-3);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.clock__row {
		display: grid;
		grid-template-columns: 4rem auto 4rem auto auto;
		gap: var(--space-3);
		align-items: center;
		justify-content: start;
	}

	.clock__colon {
		font-weight: var(--weight-bold);
	}

	.clock__error {
		margin: var(--space-3) 0 0;
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--message-error-fg);
	}
</style>
