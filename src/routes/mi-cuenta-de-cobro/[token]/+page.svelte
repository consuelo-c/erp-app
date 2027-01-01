<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import ClientMenu from '#lib/components/ClientMenu.svelte';
	import ReceivablePrintout from '#lib/components/ReceivablePrintout.svelte';
	import type { PageProps } from './$types';

	const SHEET_WIDTH = 816;

	let { data }: PageProps = $props();

	const printout = $derived(data.printout);
	let availableWidth = $state(SHEET_WIDTH);
	const scale = $derived(Math.min(1, availableWidth / SHEET_WIDTH));
</script>

<svelte:head>
	<title>Cuenta de cobro Nº {printout.id} · {printout.company.COMPANY_NAME}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
	{#if data.menu}
		<ClientMenu items={data.menu} />
	{/if}
	<div class="toolbar">
		<Button type="button" size="sm" inline onclick={() => window.print()}>Imprimir</Button>
	</div>
	<div class="sheet" bind:clientWidth={availableWidth}>
		<div class="scaled" style:--scale={scale}>
			<ReceivablePrintout {printout} />
		</div>
	</div>
</div>

<style>
	.page {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		min-height: 100vh;
		padding: var(--space-10) var(--screen-pad-x);
		background: var(--surface-subtle);
	}

	.toolbar {
		display: flex;
		justify-content: flex-end;
	}

	.scaled {
		zoom: var(--scale);
	}

	@media print {
		.page {
			display: block;
			min-height: 0;
			padding: 0;
			background: none;
		}

		.toolbar,
		.page > :global(.client-menu) {
			display: none;
		}

		.scaled {
			zoom: 1;
		}
	}
</style>
