<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import FormBanner from '$lib/components/FormBanner.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Select from '$lib/components/Select.svelte';
	import Textarea from '$lib/components/Textarea.svelte';
	import { createMessageErrors } from '$lib/form-errors.svelte';
	import { ORDER_STATUS_LABELS } from '$lib/labels';
	import type { OrderStatus } from '$lib/server/services/orders';

	interface Props {
		open: boolean;
		orderId: number;
		status: OrderStatus;
		message: string | undefined;
	}

	let { open = $bindable(), orderId, status, message }: Props = $props();

	const correction = createMessageErrors('status', 'correctMessage', () => message);

	let chosen = $state('');
	let reason = $state('');

	const options = $derived(
		(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).filter(
			(each) => each !== status && 'CANCELLED' !== each
		)
	);

	$effect(() => {
		if (open) {
			chosen = '';
			reason = '';
			correction.reopen();
		}
	});
</script>

<Modal
	bind:open
	title="Corregir estado del pedido #{orderId}"
	body="Cambia el estado sin seguir el orden de los pasos. No mueve dinero ni inventario; los reembolsos se registran en «Cobrar o devolver»."
>
	<form
		id="correct-status"
		method="POST"
		action="?/corregir"
		novalidate
		use:enhance={correction.submit(() => async ({ result, update }) => {
			if ('success' === result.type) {
				open = false;
			}
			await update({ reset: false });
		})}
	>
		<FormBanner message={correction.errors.banner} />
		<Field label="Nuevo estado" id="correct-status-to" error={correction.errors.of('status')}>
			<Select
				id="correct-status-to"
				name="status"
				aria-invalid={undefined !== correction.errors.of('status')}
				bind:value={chosen}
			>
				<option value="">Escoge el nuevo estado</option>
				{#each options as each (each)}
					<option value={each}>{ORDER_STATUS_LABELS[each]}</option>
				{/each}
			</Select>
		</Field>
		<Field label="Motivo (opcional)" id="correct-status-reason">
			<Textarea
				id="correct-status-reason"
				name="reason"
				placeholder="Ej. Lo marcaron como entregado por error"
				bind:value={reason}
			/>
		</Field>
	</form>
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (open = false)}>Volver</Button>
		<Button type="submit" form="correct-status" size="md">Corregir estado</Button>
	{/snippet}
</Modal>
