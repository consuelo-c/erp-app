<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Button from '$lib/components/Button.svelte';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Select from '$lib/components/Select.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { formatBalance, formatPesos } from '$lib/format';
	import { parsePesos } from '$lib/payroll';
	import type { Giver, Receiver } from '$lib/server/services/cash-handovers';

	// An entrega de efectivo: the giver's cash and the deposits they hold. «Recibido» starts at the
	// giver's whole Efectivo por entregar and every deposit ticked; picking another giver starts over.
	// The drawer picks «Recibió» (`receivers`); a Sales rep receives her own, so it isn't asked.
	// `returnTo` is the person whose statement the form was opened from, posted as `volver` so the
	// save goes back to it.
	interface Props {
		givers: Giver[];
		receivers?: Receiver[];
		defaultReceiver?: number | null;
		chosenGiver?: string | null;
		returnTo?: string | null;
		today: string;
		form: { message?: string; errors?: Record<string, string> } | null;
	}

	let {
		givers,
		receivers,
		defaultReceiver = null,
		chosenGiver = null,
		returnTo = null,
		today,
		form
	}: Props = $props();

	const errorOf = (name: string): string | undefined => form?.errors?.[name];

	const initialGiver = $derived(
		givers.find(({ employeeId }) => String(employeeId) === chosenGiver) ?? givers[0]
	);

	let giverId = $derived(String(initialGiver?.employeeId ?? ''));
	const giver = $derived(givers.find(({ employeeId }) => String(employeeId) === giverId));

	const wholePending = (person: Giver | undefined) =>
		formatPesos(Math.max(person?.pending ?? 0, 0));
	const allDeposits = (person: Giver | undefined) =>
		person?.deposits.map(({ orderId }) => orderId) ?? [];

	let amountText = $derived(wholePending(initialGiver));
	let tickedIds = $derived(allDeposits(initialGiver));

	const amount = $derived(parsePesos(amountText));
	const depositsAmount = $derived(
		(giver?.deposits ?? [])
			.filter(({ orderId }) => tickedIds.includes(orderId))
			.reduce((total, deposit) => total + deposit.amount, 0)
	);

	let receiverId = $derived(String(defaultReceiver ?? ''));
	const receiverName = $derived(
		receivers?.find(({ employeeId }) => String(employeeId) === receiverId)?.name
	);

	function pickGiver() {
		amountText = wholePending(giver);
		tickedIds = allDeposits(giver);
	}

	function giverHint(person: Giver): string {
		return [
			`Por entregar: ${formatBalance(person.pending)}`,
			`Depósitos en poder: ${formatPesos(person.depositsHeld)}`
		].join(' · ');
	}

	let isConfirmOpen = $state(false);

	// The fields are checked before asking, since the dialog covers them.
	function askToConfirm(event: MouseEvent) {
		if ((event.currentTarget as HTMLButtonElement).form?.reportValidity()) {
			isConfirmOpen = true;
		}
	}

	// A failed save keeps what was typed and ticked; the dialog closes once the server answers.
	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			isConfirmOpen = false;
		};
	};
</script>

<UnsavedChangesGuard form="handover" />

{#if 0 === givers.length}
	<p class="meta">Nadie tiene efectivo ni depósitos por entregar.</p>
{:else}
	<form id="handover" method="POST" use:enhance={keepValues}>
		{#if null !== returnTo}
			<input type="hidden" name="volver" value={returnTo} />
		{/if}
		<div class="form-stack">
			<Field
				label="Entregó"
				id="employee_id"
				hint={giver ? giverHint(giver) : undefined}
				error={errorOf('employee_id')}
			>
				<Select id="employee_id" name="employee_id" bind:value={giverId} onchange={pickGiver}>
					{#each givers as person (person.employeeId)}
						<option value={String(person.employeeId)}>{person.name}</option>
					{/each}
				</Select>
			</Field>

			{#if receivers}
				<Field label="Recibió" id="receiver_employee_id" error={errorOf('receiver_employee_id')}>
					<Select
						id="receiver_employee_id"
						name="receiver_employee_id"
						bind:value={receiverId}
						required
					>
						<option value="" disabled>Escoge quién recibió</option>
						{#each receivers as receiver (receiver.employeeId)}
							<option value={String(receiver.employeeId)}>{receiver.name}</option>
						{/each}
					</Select>
				</Field>
			{/if}

			<div class="field-row">
				<Field label="Recibido" id="amount" error={errorOf('amount')}>
					<Input
						id="amount"
						name="amount"
						inputmode="numeric"
						placeholder="$0"
						bind:value={amountText}
						aria-invalid={undefined !== errorOf('amount')}
					/>
				</Field>
				<Field label="Fecha" id="handover_date" error={errorOf('handover_date')}>
					<Input
						id="handover_date"
						name="handover_date"
						type="date"
						value={today}
						required
						aria-invalid={undefined !== errorOf('handover_date')}
					/>
				</Field>
			</div>

			{#if 0 < (giver?.deposits.length ?? 0)}
				<Choice
					legend="Depósitos"
					layout="none"
					hint={errorOf('deposits') ?? 'Desmarca los que se queda quien entregó.'}
				>
					<div class="clients__list">
						{#each giver?.deposits ?? [] as deposit (deposit.orderId)}
							<label class="client">
								<input
									type="checkbox"
									name="deposits"
									value={deposit.orderId}
									bind:group={tickedIds}
								/>
								<span class="client__text">
									<span class="client__name">Pedido #{deposit.orderId}</span>
									<span class="meta">{deposit.clientName} · {formatPesos(deposit.amount)}</span>
								</span>
							</label>
						{/each}
					</div>
				</Choice>
			{/if}

			<Field label="Nota (opcional)" id="note">
				<Input id="note" name="note" placeholder="Ej. Viene con el sobre del #1061" />
			</Field>
		</div>

		{#if form?.message}
			<div class="handover__notice">
				<Notice tone="error">{form.message}</Notice>
			</div>
		{/if}

		<div class="screen__action">
			<Button type="button" onclick={askToConfirm}>Guardar entrega</Button>
		</div>
	</form>

	<Modal
		bind:open={isConfirmOpen}
		title="Confirmar entrega"
		body="La entrega no cambia la caja ni lleva número de recibo."
	>
		<ul class="detail-list">
			<li class="detail-list__row--plain"><span>Entregó</span><span>{giver?.name}</span></li>
			{#if receiverName}
				<li class="detail-list__row--plain"><span>Recibió</span><span>{receiverName}</span></li>
			{/if}
			<li><span>Recibido</span><span>{formatPesos(amount)}</span></li>
			<li><span>Depósitos</span><span>{formatPesos(depositsAmount)}</span></li>
			<li class="detail-list__row--plain">
				<span>Queda por entregar</span><span>{formatBalance((giver?.pending ?? 0) - amount)}</span>
			</li>
		</ul>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isConfirmOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="handover" size="md">Confirmar</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.handover__notice {
		margin-top: var(--space-8);
	}
</style>
