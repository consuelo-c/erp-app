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

	// An entrega de efectivo out of the giver's envelope. «De» is a GET form, so the giver is a URL:
	// changing it reloads the figures and «Monto» starts over. Once «A» is chosen, «Monto» starts at
	// what the giver hands in: to the drawer, «Tiene» less the company's «Depósitos por devolver»,
	// never below $0, so the deposits stay at hand; to a Sales rep, all of «Tiene». It stays editable,
	// up to «Tiene». The drawer picks «A» (`receivers`); a Sales rep receives her own, so it isn't
	// asked (null). `back` is the statement the form was opened from, following «De», posted as
	// `volver` so the save goes back to it.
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
	// A Sales rep receiving her own isn't the drawer; the drawer's form waits for «A».
	const isReceiverChosen = $derived(null === receivers || undefined !== receiver);

	function suggestedAmount(balance: number, isDrawer: boolean): number {
		return Math.max(0, isDrawer ? balance - depositsToReturn : balance);
	}

	let amountText = $derived(
		isReceiverChosen
			? formatPesos(suggestedAmount(giver?.balance ?? 0, receiver?.isDrawer ?? false))
			: ''
	);

	const amount = $derived(parsePesos(amountText));
	const isOverBalance = $derived(amount > (giver?.balance ?? 0));

	let isConfirmOpen = $state(false);

	// The fields are checked before asking, since the dialog covers them.
	function askToConfirm(event: MouseEvent) {
		if ((event.currentTarget as HTMLButtonElement).form?.reportValidity()) {
			isConfirmOpen = true;
		}
	}

	// A failed save keeps what was typed; the dialog closes once the server answers.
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
