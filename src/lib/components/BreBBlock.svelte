<script lang="ts">
	import Button from './Button.svelte';
	import { copyText } from '$lib/copy-text';

	let { qr, llave }: { qr: string; llave: string } = $props();

	let copied = $state(false);

	async function copy(event: MouseEvent) {
		event.stopPropagation();
		try {
			await copyText(llave);
		} catch {
			return;
		}
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

{#if llave}
	<section class="breb">
		<h2 class="section-title">
			Paga con <img class="breb__logo" src="/bre-b-logo.svg" alt="Bre-B" />
		</h2>
		<div class="breb__row">
			<p class="breb__key">Llave: {llave}</p>
			<Button variant="secondary" size="sm" inline type="button" onclick={copy}>
				{copied ? 'Copiado' : 'Copiar'}
			</Button>
		</div>
		{#if qr}
			<img class="breb__qr" src={qr} alt="Código QR de Bre-B" />
		{/if}
	</section>
{/if}

<style>
	.breb {
		margin-top: var(--space-11);
	}

	.breb__logo {
		width: auto;
		height: 1em;
		vertical-align: -0.1em;
	}

	.breb__row {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		margin-bottom: var(--space-5);
	}

	.breb__qr {
		display: block;
		width: 100%;
		max-width: 600px;
		height: auto;
		margin: 0 auto;
	}

	.breb__key {
		margin: 0;
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		overflow-wrap: anywhere;
	}
</style>
