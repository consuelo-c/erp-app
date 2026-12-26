<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Select from '#lib/components/Select.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import LatestCuadreNotice from '../LatestCuadreNotice.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatBalance, formatPesos, formatPesosInputAt } from '#lib/format.ts';
	import { handoverWarning } from '#lib/handover-warning.ts';
	import { parsePesos } from '#lib/payroll.ts';
	import type { LatestCuadre } from '#lib/latest-cuadre.ts';
	import type { PersonWithTab, Receiver } from '#lib/server/services/cash-handovers.ts';

	interface Props {
		givers: PersonWithTab[];
		giver: PersonWithTab | null;
		receivers: Receiver[] | null;
		defaultReceiver: number | null;
		back?: number | null;
		cancelHref: string;
		latestCuadres: Record<number, LatestCuadre>;
		today: string;
		form: { message?: string; errors?: Record<string, string> } | null;
	}

	let {
		givers,
		giver,
		receivers,
		defaultReceiver,
		back = null,
		cancelHref,
		latestCuadres,
		today,
		form
	}: Props = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;

	let receiverId = $derived(String(defaultReceiver ?? ''));
	const receiver = $derived(receivers?.find(({ employeeId }) => String(employeeId) === receiverId));

	let amountText = $state('');
	/* svelte-ignore state_referenced_locally */
	let handoverDate = $state(today);
	const receiverLine = $derived(
		receivers
			? (latestCuadres[Number(receiverId)] ?? null)
			: (Object.entries(latestCuadres).find(
					([employeeId]) => Number(employeeId) !== giver?.employeeId
				)?.[1] ?? null)
	);

	const amount = $derived(parsePesos(amountText));
	const warning = $derived(handoverWarning(amountText, giver?.balance ?? 0));
	const remaining = $derived((giver?.balance ?? 0) - amount);

	let isConfirmOpen = $state(false);

	function askToConfirm() {
		isConfirmOpen = true;
	}

	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			isConfirmOpen = false;
		};
	};
</script>

{#snippet over()}
	<span class="negative">{warning}</span>
{/snippet}

<UnsavedChangesGuard form="handover" />

{#if null === giver}
	<p class="meta">Nadie tiene efectivo por entregar.</p>
{:else}
	<form
		method="get"
		class="giver"
		novalidate
		onchange={(event) => event.currentTarget.requestSubmit()}
	>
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
	</ul>

	<form
		id="handover"
		class="handover"
		method="POST"
		novalidate
		use:enhance={withBannerScroll(keepValues)}
	>
		<FormBanner message={errors.banner} />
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
					error={errorOf('amount')}
					hint={warning ? over : undefined}
				>
					<Input
						id="amount"
						name="amount"
						inputmode="numeric"
						placeholder="$0"
						bind:value={amountText}
						oninput={(event) => {
							const input = event.currentTarget;
							const { text, caret } = formatPesosInputAt(
								input.value,
								input.selectionStart ?? input.value.length
							);
							input.value = text;
							input.setSelectionRange(caret, caret);
							amountText = text;
						}}
						required
						aria-invalid={undefined !== errorOf('amount')}
					/>
				</Field>
				<Field label="Fecha" id="handover_date" error={errorOf('handover_date')}>
					<Input
						id="handover_date"
						name="handover_date"
						type="date"
						bind:value={handoverDate}
						required
						aria-invalid={undefined !== errorOf('handover_date')}
					/>
				</Field>
			</div>

			<LatestCuadreNotice line={latestCuadres[giver.employeeId] ?? null} date={handoverDate} />
			<LatestCuadreNotice line={receiverLine} date={handoverDate} />

			<p class="meta" class:negative={remaining < 0} aria-live="polite">
				Queda con {formatBalance(remaining)}
			</p>

			<Field label="Nota (opcional)" id="note" error={errorOf('note')}>
				<Textarea id="note" name="note" placeholder="Ej. Viene con el sobre del #1061" />
			</Field>
		</div>

		<div class="screen__action">
			<Button href={cancelHref} variant="secondary">Cancelar</Button>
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
				<span>Queda con</span><span class:negative={remaining < 0}>{formatBalance(remaining)}</span>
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
	.giver,
	.figures,
	.handover {
		max-width: 560px;
	}

	.negative {
		color: var(--warning-fg);
	}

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
</style>
