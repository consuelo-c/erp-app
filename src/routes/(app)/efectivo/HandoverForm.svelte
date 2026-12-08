<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Select from '$lib/components/Select.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { formatBalance, formatPesos } from '$lib/format';
	import { parsePesos } from '$lib/payroll';
	import type { PersonWithTab, Receiver } from '$lib/server/services/cash-handovers';

	interface Props {
		givers: PersonWithTab[];
		giver: PersonWithTab | null;
		receivers: Receiver[] | null;
		defaultReceiver: number | null;
		depositsToReturn: number;
		back?: number | null;
		today: string;
		form: { message?: string; errors?: Record<string, string> } | null;
	}

	let {
		givers,
		giver,
		receivers,
		defaultReceiver,
		depositsToReturn,
		back = null,
		today,
		form
	}: Props = $props();

	const errorOf = (name: string): string | undefined => form?.errors?.[name];

	let receiverId = $derived(String(defaultReceiver ?? ''));
	const receiver = $derived(receivers?.find(({ employeeId }) => String(employeeId) === receiverId));
	const isReceiverChosen = $derived(null === receivers || undefined !== receiver);

	let amountText = $derived(isReceiverChosen ? formatPesos(giver?.balance ?? 0) : '');

	const amount = $derived(parsePesos(amountText));
	const isOverBalance = $derived(amount > (giver?.balance ?? 0));

	let isConfirmOpen = $state(false);

	function askToConfirm(event: MouseEvent) {
		if ((event.currentTarget as HTMLButtonElement).form?.reportValidity()) {
			isConfirmOpen = true;
		}
	}

	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			isConfirmOpen = false;
		};
	};
</script>

<UnsavedChangesGuard form="handover" />

{#if null === giver}
	<p class="meta">Nadie tiene efectivo por entregar.</p>
{:else}
	<form method="get" class="giver" onchange={(event) => event.currentTarget.requestSubmit()}>
		{#if null !== back}
			<input type="hidden" name="volver" value={back} />
		{/if}
		<Field label="De" id="de" error={errorOf('employee_id')}>
			<Select id="de" name="de" value={String(giver.employeeId)}>
				{#each givers as person (person.employeeId)}
					<option value={String(person.employeeId)}>{person.name}</option>
				{/each}
			</Select>
		</Field>
	</form>

	<ul class="detail-list figures">
		<li class="detail-list__row--strong">
			<span>Tiene</span><span>{formatBalance(giver.balance)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Depósitos por devolver</span><span>{formatPesos(depositsToReturn)}</span>
		</li>
	</ul>

	<form id="handover" method="POST" use:enhance={keepValues}>
		{#if null !== back}
			<input type="hidden" name="volver" value={back} />
		{/if}
		<input type="hidden" name="employee_id" value={giver.employeeId} />
		<div class="form-stack">
			{#if receivers}
				<Field label="A" id="receiver_employee_id" error={errorOf('receiver_employee_id')}>
					<Select
						id="receiver_employee_id"
						name="receiver_employee_id"
						bind:value={receiverId}
						required
					>
						<option value="" disabled>Escoge quién recibe</option>
						{#each receivers as option (option.employeeId)}
							<option value={String(option.employeeId)}>{option.name}</option>
						{/each}
					</Select>
				</Field>
			{/if}

			<div class="field-row">
				<Field
					label="Monto"
					id="amount"
					error={errorOf('amount') ??
						(isOverBalance ? `Supera lo que tiene: ${formatBalance(giver.balance)}` : undefined)}
				>
					<Input
						id="amount"
						name="amount"
						inputmode="numeric"
						placeholder="$0"
						bind:value={amountText}
						required
						aria-invalid={undefined !== errorOf('amount') || isOverBalance}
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

			<p class="meta" aria-live="polite">
				Queda con {formatBalance(giver.balance - amount)}
			</p>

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
			<li class="detail-list__row--plain"><span>De</span><span>{giver.name}</span></li>
			{#if receiver}
				<li class="detail-list__row--plain"><span>A</span><span>{receiver.name}</span></li>
			{/if}
			<li><span>Monto</span><span>{formatPesos(amount)}</span></li>
			<li class="detail-list__row--plain">
				<span>Queda con</span><span>{formatBalance(giver.balance - amount)}</span>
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
	.giver {
		margin-bottom: var(--space-9);
	}

	.figures {
		margin-bottom: var(--space-9);
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.handover__notice {
		margin-top: var(--space-8);
	}
</style>
