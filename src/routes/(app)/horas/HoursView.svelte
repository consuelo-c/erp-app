<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import WeekPicker from '#lib/components/WeekPicker.svelte';
	import { addDays, formatWeekRange, getWeekStart } from '#lib/datetime.ts';
	import type { Hours } from '#lib/server/services/timesheets.ts';
	import DayPunches from './DayPunches.svelte';
	import WeekList from './WeekList.svelte';

	interface Props {
		hours: Hours;
		today: string;
		href: (query: { dia?: string; semana?: string }) => string;
		employeeName?: string;
		employeeId?: number;
		form?: { message?: string; errors?: Record<string, string> } | null;
	}

	let { hours, today, href, employeeName, employeeId, form }: Props = $props();

	const currentWeek = $derived(getWeekStart(today));
	const weekStart = $derived(hours.week[0].workDate);
	const isDayInWeek = $derived(hours.week.some(({ workDate }) => hours.day.workDate === workDate));

	function weekHref(start: string): string {
		return href(start === currentWeek ? {} : { semana: start });
	}

	function dayHref(workDate: string): string {
		return href(workDate === today ? {} : { dia: workDate });
	}
</script>

{#if isDayInWeek}
	<DayPunches
		day={hours.day}
		isToday={today === hours.day.workDate}
		{employeeName}
		{employeeId}
		{form}
	/>
{:else}
	{#if employeeName}
		<p class="meta">{employeeName}</p>
	{/if}
	<Notice tone="info">Toca un día de la semana para ver o corregir sus marcas.</Notice>
{/if}
<section class="week">
	<WeekPicker
		title="Semana"
		range={formatWeekRange(weekStart)}
		previousHref={weekHref(addDays(weekStart, -7))}
		nextHref={weekStart < currentWeek ? weekHref(addDays(weekStart, 7)) : null}
	/>
	<WeekList days={hours.week} {today} selectedDate={hours.day.workDate} {dayHref} />
</section>

<style>
	.week {
		margin-top: var(--section-gap);
	}
</style>
