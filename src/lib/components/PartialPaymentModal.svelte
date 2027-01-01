<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { formatPesos } from '#lib/format.ts';
	import { isPartlyPaid } from '#lib/receivable-print.ts';

	type Props = {
		open?: boolean;
		receivable: { paid: number; balance: number; isVoid: boolean };
		action: 'imprimir' | 'descargar';
		onconfirm: () => void;
	};

	let { open = $bindable(false), receivable, action, onconfirm }: Props = $props();

	const verb = $derived('imprimir' === action ? 'imprimir' : 'descargar');
	const confirmLabel = $derived(
		'imprimir' === action ? 'Imprimir de todos modos' : 'Descargar de todos modos'
	);
</script>

{#snippet body()}
	Usted va a {verb} una cuenta de cobro con
	<strong class="phrase">Abono y Saldo pendiente</strong>.
	<span class="figures">
		Pagado {formatPesos(receivable.paid)} · Saldo {formatPesos(receivable.balance)}
	</span>
{/snippet}

{#if isPartlyPaid(receivable)}
	<Modal bind:open title="Cuenta de cobro con abono" {body}>
		{#snippet actions()}
			<Button type="button" variant="outlined" onclick={() => (open = false)}>Cancelar</Button>
			<Button
				type="button"
				onclick={() => {
					open = false;
					onconfirm();
				}}
			>
				{confirmLabel}
			</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.phrase {
		color: var(--message-error-fg);
	}

	.figures {
		display: block;
		margin-top: var(--space-4);
	}
</style>
