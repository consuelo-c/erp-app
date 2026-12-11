<script lang="ts">
	import Button from './Button.svelte';

	let { qr, llave }: { qr: string; llave: string } = $props();

	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(llave);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

{#if llave}
	<section class="breb">
		<h2 class="section-title">Paga con Bre-B</h2>
		{#if qr}
			<img class="breb__qr" src={qr} alt="Código QR de Bre-B" />
		{/if}
		<p class="breb__key">Llave: {llave}</p>
		<Button variant="secondary" size="sm" inline type="button" onclick={copy}>
			{copied ? 'Copiada' : 'Copiar'}
		</Button>
	</section>
{/if}

<style>
	.breb {
		margin-top: var(--space-11);
	}

	.breb__qr {
		display: block;
		width: 100%;
		max-width: 600px;
		height: auto;
		margin: 0 auto var(--space-5);
	}

	.breb__key {
		margin: 0 0 var(--space-4);
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		overflow-wrap: anywhere;
	}
</style>
