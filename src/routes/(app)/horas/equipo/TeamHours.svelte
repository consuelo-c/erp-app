<script lang="ts">
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import { resolve } from '$app/paths';
	import Card from '#lib/components/Card.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import WeekPicker from '#lib/components/WeekPicker.svelte';
	import {
		addDays,
		formatClockTime,
		formatShortClockTime,
		formatWeekday,
		formatWeekRange,
		getWeekStart
	} from '#lib/datetime.ts';
	import { formatHours } from '#lib/format.ts';
	import { PUNCH_LABELS, TEAM_HOURS_LABELS } from '#lib/labels.ts';
	import type { Punch, TeamMember } from '#lib/server/services/timesheets.ts';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const punches = Object.keys(PUNCH_LABELS) as Punch[];
	const currentWeek = $derived(getWeekStart(data.today));

	function weekHref(weekStart: string): string {
		return resolve('/(app)/horas/equipo/[semana]', { semana: weekStart });
	}

	function show(time: string | null, format: (clockTime: string) => string): string {
		return null === time ? '—' : format(time);
	}
</script>

<PrototypeSwitcher
	prefix="equipo"
	variants={[
		{ key: 'Hoy', name: 'today' },
		{ key: 'A', name: 'totals labels wrap' },
		{ key: 'B', name: 'tighter cells below 360px' },
		{ key: 'C', name: 'A + B, first column flush' }
	]}
/>

{#snippet totals(member: TeamMember)}
	{#each member.hours as row (row.concept)}
		<tr>
			<td colspan="4"><b>{TEAM_HOURS_LABELS[row.concept]}</b></td>
			<td class="num"><b>{formatHours(row.minutes)}</b></td>
		</tr>
	{/each}
{/snippet}

<svelte:head>
	<title>Equipo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Equipo" />
	{/snippet}

	<WeekPicker
		title="Semana"
		range={formatWeekRange(data.weekStart)}
		previousHref={weekHref(addDays(data.weekStart, -7))}
		nextHref={data.weekStart < currentWeek ? weekHref(addDays(data.weekStart, 7)) : null}
	/>

	{#if 0 === data.team.length}
		<Notice tone="info">Nadie trabajaba en la empresa esa semana</Notice>
	{/if}

	<div class="team-cards">
		{#each data.team as member (member.employeeId)}
			<Card>
				{#snippet head()}
					<b>{member.fullName}</b><span class="meta">{member.position}</span>
				{/snippet}
				<table class="table">
					<thead>
						<tr>
							<th rowspan="2">Día</th>
							<th class="num" colspan="2">Mañana</th>
							<th class="num" colspan="2">Tarde</th>
						</tr>
						<tr>
							<th class="num">Inicio</th>
							<th class="num">Fin</th>
							<th class="num">Inicio</th>
							<th class="num">Fin</th>
						</tr>
					</thead>
					<tbody>
						{#each member.days as day (day.workDate)}
							<tr>
								<td>{formatWeekday(day.workDate)}</td>
								{#each punches as punch (punch)}
									<td class="num">{show(day.punches[punch], formatShortClockTime)}</td>
								{/each}
							</tr>
						{/each}
						{@render totals(member)}
					</tbody>
				</table>
			</Card>
		{/each}
	</div>

	<table class="table team-table">
		<thead>
			<tr>
				<th>Empleado</th>
				<th>Día</th>
				{#each punches as punch (punch)}
					<th class="num">{PUNCH_LABELS[punch]}</th>
				{/each}
			</tr>
		</thead>
		{#each data.team as member (member.employeeId)}
			<tbody>
				{#each member.days as day, i (day.workDate)}
					<tr>
						{#if 0 === i}
							<td class="team-table__employee" rowspan={member.days.length + member.hours.length}>
								<b>{member.fullName}</b>
								<div class="meta">{member.position}</div>
							</td>
						{/if}
						<td>{formatWeekday(day.workDate)}</td>
						{#each punches as punch (punch)}
							<td class="num">{show(day.punches[punch], formatClockTime)}</td>
						{/each}
					</tr>
				{/each}
				{@render totals(member)}
			</tbody>
		{/each}
	</table>
</Screen>

<style>
	.table {
		width: 100%;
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

	.table thead tr:first-child th[colspan] {
		border-bottom: 0;
	}

	.table td {
		padding: var(--space-4);
		white-space: nowrap;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.table tbody + tbody {
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.team-table {
		display: none;
	}

	.team-table__employee {
		vertical-align: top;
	}

	@container (width >= 1024px) {
		.team-cards {
			display: none;
		}

		.team-table {
			display: table;
		}
	}
</style>
