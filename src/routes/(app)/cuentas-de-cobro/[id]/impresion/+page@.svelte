<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import PartialPaymentModal from '#lib/components/PartialPaymentModal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { ReceivablePdf } from '#lib/pdf-download.svelte.ts';
	import { isPartlyPaid } from '#lib/receivable-print.ts';
	import ReceivablePrintout from '#lib/components/ReceivablePrintout.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const printout = $derived(data.printout);
	let isConfirmOpen = $state(false);
	const pdf = new ReceivablePdf(
		() => printout,
		() => resolve('/(app)/cuentas-de-cobro/[id]/pdf', { id: String(printout.id) })
	);

	function print() {
		if (isPartlyPaid(printout)) {
			isConfirmOpen = true;
		} else {
			window.print();
		}
	}
</script>

<svelte:head>
	<title>Cuenta de cobro Nº {printout.id} · {printout.company.COMPANY_NAME}</title>
</svelte:head>

<div class="page">
	<div class="toolbar">
		<Button
			href={resolve('/(app)/cuentas-de-cobro/[id]', { id: String(printout.id) })}
			variant="outlined"
			size="sm"
			inline
		>
			Volver a la cuenta de cobro
		</Button>
		<div class="actions">
			<Button
				type="button"
				variant="outlined"
				size="sm"
				inline
				disabled={pdf.downloader.isBusy}
				onclick={pdf.ask}
			>
				Descargar PDF
			</Button>
			<Button type="button" size="sm" inline onclick={print}>Imprimir</Button>
		</div>
	</div>
	{#if pdf.downloader.isBusy}
		<div class="pdf-error">
			<Notice tone="info">Generando PDF… Puede tardar unos segundos.</Notice>
		</div>
	{:else if pdf.downloader.error}
		<div class="pdf-error"><Notice tone="error">{pdf.downloader.error}</Notice></div>
	{/if}

	<ReceivablePrintout {printout} />
</div>

<PartialPaymentModal
	bind:open={isConfirmOpen}
	receivable={printout}
	action="imprimir"
	onconfirm={() => window.print()}
/>
<PartialPaymentModal
	bind:open={pdf.isConfirmOpen}
	receivable={printout}
	action="descargar"
	onconfirm={pdf.download}
/>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		min-height: 100vh;
		padding: var(--space-10) var(--screen-pad-x);
		background: var(--surface-subtle);
	}

	.toolbar {
		display: flex;
		gap: var(--control-gap);
		justify-content: space-between;
		width: 816px;
		max-width: 100%;
	}

	.actions {
		display: flex;
		gap: var(--control-gap);
	}

	.pdf-error {
		width: 816px;
		max-width: 100%;
	}

	@media print {
		.page {
			display: block;
			min-height: 0;
			padding: 0;
			background: none;
		}

		.toolbar,
		.pdf-error {
			display: none;
		}
	}
</style>
