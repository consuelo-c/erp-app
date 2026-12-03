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
	import type { HandoverGiver, PersonWithTab, Receiver } from '$lib/server/services/cash-handovers';

	// An entrega de efectivo: the giver's cash and the deposits they hold. «De», «Desde» and «Hasta»
	// are a GET form, so the giver and the range are a URL: changing one reloads the figures, and
	// «Monto» and the ticks start over. Picking another giver drops the range, so it's theirs.
	// «Monto» starts at what the range should hold in cash; the deposits that came into the giver's
	// hands in the range start ticked. The drawer picks «A» (`receivers`); a Sales rep receives her
	// own, so it isn't asked (null). `back` is the statement the form was opened from, following «De»,
	// posted as `volver` so the save goes back to it.
	interface Props {
		givers: PersonWithTab[];
		giver: HandoverGiver | null;
		receivers: Receiver[] | null;
		defaultReceiver: number | null;
		back?: number | null;
		today: string;
		form: { message?: string; errors?: Record<string, string> } | null;
	}

	let { givers, giver, receivers, defaultReceiver, back = null, today, form }: Props = $props();

	const errorOf = (name: string): string | undefined => form?.errors?.[name];

	let amountText = $derived(formatPesos(giver?.startingAmount ?? 0));
	let tickedIds = $derived(
		giver?.deposits.filter(({ isInRange }) => isInRange).map(({ orderId }) => orderId) ?? []
	);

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

	// Another giver takes their own range: Desde and Hasta go blank, so the URL leaves them out.
	function reload(event: Event & { currentTarget: HTMLFormElement }) {
		const giverAndRange = event.currentTarget;
		if ('de' === (event.target as HTMLElement).id) {
			for (const name of ['desde', 'hasta']) {
				(giverAndRange.elements.namedItem(name) as HTMLInputElement).value = '';
			}
		}
		giverAndRange.requestSubmit();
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

{#if null === giver}
	<p class="meta">Nadie tiene efectivo ni depósitos por entregar.</p>
{:else}
	<form method="get" class="range" onchange={reload}>
		{#if null !== back}
			<input type="hidden" name="volver" value={back} />
		{/if}
		<div class="range__giver">
			<Field label="De" id="de" error={errorOf('employee_id')}>
				<Select id="de" name="de" value={String(giver.employeeId)}>
					{#each givers as person (person.employeeId)}
						<option value={String(person.employeeId)}>{person.name}</option>
					{/each}
				</Select>
			</Field>
		</div>
		<Field label="Desde" id="desde">
			<Input id="desde" name="desde" type="date" value={giver.range.from} />
		</Field>
		<Field label="Hasta" id="hasta">
			<Input id="hasta" name="hasta" type="date" value={giver.range.to} />
		</Field>
	</form>

	<h2 class="section-title">Tiene por entregar</h2>
	<ul class="detail-list figures">
		<li class="detail-list__row--plain">
			<span>Efectivo por entregar</span><span>{formatBalance(giver.pending)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Depósitos de clientes</span><span>{formatPesos(giver.depositsHeld)}</span>
		</li>
		<li class="detail-list__row--strong">
			<span>Total</span><span>{formatBalance(giver.pending + giver.depositsHeld)}</span>
		</li>
	</ul>

	<h2 class="section-title">En estas fechas</h2>
	<ul class="detail-list figures">
		<li class="detail-list__row--plain">
			<span>Efectivo</span><span>{formatBalance(giver.rangeCash)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Depósitos</span><span>{formatPesos(giver.rangeDeposits)}</span>
		</li>
		<li class="detail-list__row--strong">
			<span>Debe traer</span><span>{formatBalance(giver.rangeCash + giver.rangeDeposits)}</span>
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
						{#each receivers as receiver (receiver.employeeId)}
							<option value={String(receiver.employeeId)}>{receiver.name}</option>
						{/each}
					</Select>
				</Field>
			{/if}

			<div class="field-row">
				<Field label="Monto" id="amount" error={errorOf('amount')}>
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

			{#if 0 < giver.deposits.length}
				<Choice
					legend="Depósitos"
					layout="none"
					hint={errorOf('deposits') ?? 'Desmarca los que se queda quien entregó.'}
				>
					<div class="clients__list">
						{#each giver.deposits as deposit (deposit.orderId)}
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
			<li class="detail-list__row--plain"><span>De</span><span>{giver.name}</span></li>
			{#if receiverName}
				<li class="detail-list__row--plain"><span>A</span><span>{receiverName}</span></li>
			{/if}
			<li><span>Monto</span><span>{formatPesos(amount)}</span></li>
			<li><span>Depósitos</span><span>{formatPesos(depositsAmount)}</span></li>
			<li class="detail-list__row--plain">
				<span>Queda por entregar</span><span>{formatBalance(giver.pending - amount)}</span>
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
	.range {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-5);
		margin-bottom: var(--space-9);
	}

	.range__giver {
		grid-column: 1 / -1;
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
