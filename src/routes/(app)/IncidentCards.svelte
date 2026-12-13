<script lang="ts">
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Field from '$lib/components/Field.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import { formatInstant, formatInstantTime, formatShortDay, getInstantDate } from '$lib/datetime';
	import {
		INCIDENT_OUTCOME_LABELS,
		INCIDENT_STATUS_LABELS,
		RESPONSIBLE_PARTY_LABELS
	} from '$lib/labels';
	import type { Incident, ResponsibleParty } from '$lib/server/services/incidents';

	interface Props {
		incidents: Incident[];
		volver: string;
		reportHref: string | null;
		partyHint?: string;
		buttonSize?: 'sm';
	}

	let { incidents, volver, reportHref, partyHint, buttonSize }: Props = $props();

	let selected = $state<Incident | null>(null);
	let isReverseOpen = $state(false);
	let isAssignOpen = $state(false);
	let party = $state<ResponsibleParty>('UNDETERMINED');
	let reverseMessage = $state<string | undefined>();
	let assignMessage = $state<string | undefined>();
	const parties = Object.entries(RESPONSIBLE_PARTY_LABELS) as [ResponsibleParty, string][];

	function incidentHref(incident: Incident, action = ''): string {
		const path = resolve('/(app)/novedades/[id]', { id: String(incident.id) });
		return `${path}${action}${'' === action ? '?' : '&'}${new URLSearchParams({ volver })}`;
	}

	function startAssign(incident: Incident) {
		selected = incident;
		party = incident.responsibleParty;
		assignMessage = undefined;
		isAssignOpen = true;
	}
	let reversalReason = $state('');
	const givenBack = $derived(
		selected?.items.filter((item) => 'RECOVERABLE' !== item.outcome) ?? []
	);

	function startReverse(incident: Incident) {
		selected = incident;
		reversalReason = '';
		reverseMessage = undefined;
		isReverseOpen = true;
	}

	function reportedWhen({ reportedAt }: Incident): string {
		return `${formatShortDay(getInstantDate(reportedAt))} · ${formatInstantTime(reportedAt)}`;
	}

	function reporterLine(incident: Incident): string {
		return incident.isReportedByActor ? 'Reportaste tú' : `Reportó ${incident.reportedBy}`;
	}

	function isFrozenForReporter(incident: Incident): boolean {
		return incident.isReportedByActor && incident.isFrozen && !incident.canReverse;
	}

	function isResponsiblePartyPending(incident: Incident): boolean {
		return incident.canSetResponsibleParty && !incident.isFrozen;
	}

	function hasActions(incident: Incident): boolean {
		const canAssign = incident.canSetResponsibleParty;
		const canReverseNow = incident.canReverse && null === incident.reversalBlock;
		return incident.canCorrect || canAssign || canReverseNow;
	}

	function keepMessage(show: (message: string | undefined) => void): SubmitFunction {
		return () => {
			return async ({ result, update }) => {
				if ('failure' === result.type) {
					show(result.data?.reverseMessage ?? result.data?.assignMessage);
					return;
				}
				await update({ reset: false });
			};
		};
	}
</script>

{#each incidents as incident (incident.id)}
	<Card dimmed={null !== incident.reversal}>
		{#snippet head()}
			<b class="incident__when">{reportedWhen(incident)}</b>
			<Badge tone={'ACTIVE' === incident.status ? 'warning' : undefined}>
				{INCIDENT_STATUS_LABELS[incident.status]}
			</Badge>
		{/snippet}
		<p class="meta incident__reporter">
			{reporterLine(incident)} · Responsable: {RESPONSIBLE_PARTY_LABELS[incident.responsibleParty]}
		</p>
		<ul class="detail-list">
			{#each incident.items as item (`${item.product_id}:${item.outcome}`)}
				<li class="detail-list__row--plain">
					<span>{item.qty} × {item.name}</span>
					<span>{INCIDENT_OUTCOME_LABELS[item.outcome]}</span>
				</li>
			{/each}
		</ul>
		<p class="incident__label">Descripción</p>
		<p class="incident__description">{incident.description}</p>
		{#if incident.reversal}
			<p class="note">
				Revertida el {formatInstant(incident.reversal.reversedAt)} por {incident.reversal
					.reversedBy}: {incident.reversal.reason}
			</p>
		{:else}
			{#if isResponsiblePartyPending(incident)}
				<Notice tone="warning">
					Falta definir el responsable: si no fue el cliente, el depósito no se retiene.
				</Notice>
			{/if}
			{#if isFrozenForReporter(incident)}
				<p class="note">El Gerente ya le puso responsable: no se puede corregir.</p>
			{/if}
			{#if hasActions(incident)}
				<div class="incident__actions">
					{#if incident.canCorrect}
						<Button variant="secondary" size={buttonSize} href={incidentHref(incident)}>
							Corregir
						</Button>
					{/if}
					{#if incident.canSetResponsibleParty}
						<Button variant="secondary" size={buttonSize} onclick={() => startAssign(incident)}>
							Cambiar responsable
						</Button>
					{/if}
					{#if incident.canReverse && null === incident.reversalBlock}
						<Button variant="secondary" size={buttonSize} onclick={() => startReverse(incident)}>
							Revertir
						</Button>
					{/if}
				</div>
			{/if}
			{#if incident.canReverse && incident.reversalBlock}
				<p class="note">No se puede revertir: {incident.reversalBlock}.</p>
			{/if}
		{/if}
	</Card>
{/each}

{#if reportHref}
	<Button variant="secondary" size={buttonSize} href={reportHref}>Reportar novedad</Button>
{/if}

{#if selected}
	{@const incident = selected}
	<Modal
		bind:open={isAssignOpen}
		title="Responsable de la novedad"
		body={partyHint ?? 'Si no fue el cliente, el depósito no se retiene.'}
	>
		<form
			id="assign"
			class="form-stack"
			method="POST"
			action={incidentHref(incident, '?/responsable')}
			use:enhance={keepMessage((message) => (assignMessage = message))}
		>
			<div class="chip-row" role="radiogroup" aria-label="Responsable">
				{#each parties as [value, label] (value)}
					<Chip
						type="radio"
						name="responsible_party"
						{value}
						{label}
						checked={party === value}
						onchange={() => (party = value)}
					/>
				{/each}
			</div>
			{#if assignMessage}
				<Notice tone="error">{assignMessage}</Notice>
			{/if}
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isAssignOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="assign" size="md">Guardar</Button>
		{/snippet}
	</Modal>
	<Modal
		bind:open={isReverseOpen}
		title="¿Revertir la novedad?"
		body={0 < givenBack.length
			? 'Devuelve al inventario:'
			: 'El inventario no cambia: todo era recuperable.'}
	>
		<form
			id="reverse"
			class="form-stack"
			method="POST"
			action={incidentHref(incident, '?/revertir')}
			use:enhance={keepMessage((message) => (reverseMessage = message))}
		>
			{#if givenBack.length}
				<ul class="given-back">
					{#each givenBack as item (`${item.product_id}:${item.outcome}`)}
						<li>{item.qty} × {item.name} · {INCIDENT_OUTCOME_LABELS[item.outcome]}</li>
					{/each}
				</ul>
			{/if}
			<input type="hidden" name="id" value={incident.id} />
			<Field label="Motivo" id="reverse-reason" error={reverseMessage}>
				<textarea
					class="reason"
					id="reverse-reason"
					name="reason"
					rows="3"
					placeholder="Ej. Las sillas aparecieron en la bodega"
					aria-invalid={reverseMessage ? 'true' : undefined}
					required
					bind:value={reversalReason}></textarea>
			</Field>
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isReverseOpen = false)}>
				Volver
			</Button>
			<Button type="submit" form="reverse" size="md" disabled={'' === reversalReason.trim()}>
				Revertir
			</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	p {
		margin: 0;
	}

	.incident__reporter {
		margin-bottom: var(--space-4);
	}

	.incident__when {
		font-size: var(--text-base);
	}

	.incident__label {
		margin-top: var(--space-6);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.incident__description {
		margin: var(--space-1) 0 var(--space-4);
		font-size: var(--text-base);
		line-height: 1.4;
	}

	.incident__actions {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
		gap: var(--space-4);
		margin-top: var(--space-4);
	}

	.given-back {
		padding-left: var(--space-8);
		margin: 0;
	}

	.reason {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		resize: vertical;
		outline: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.reason:focus-visible {
		border-color: var(--border-strong);
	}
</style>
