<script lang="ts">
	import Button from './Button.svelte';

	let { qr, llave }: { qr: string; llave: string } = $props();
</script>

<svelte:head>
	<script>
		document.addEventListener('click', async (event) => {
			const button = event.target.closest('[data-copy]');
			if (!button) return;
			const text = button.dataset.copy;
			try {
				await navigator.clipboard.writeText(text);
			} catch {
				const area = document.createElement('textarea');
				area.value = text;
				area.setAttribute('readonly', '');
				area.style.position = 'fixed';
				area.style.opacity = '0';
				document.body.appendChild(area);
				area.select();
				area.setSelectionRange(0, text.length);
				const copied = document.execCommand('copy');
				area.remove();
				if (!copied) return;
			}
			button.textContent = 'Copiado';
			setTimeout(() => (button.textContent = 'Copiar'), 2000);
		});
	</script>
</svelte:head>

{#if llave}
	<section class="breb">
		<h2 class="section-title">
			Paga con <img class="breb__logo" src="/bre-b-logo.svg" alt="Bre-B" />
		</h2>
		<div class="breb__row">
			<p class="breb__key">Llave: {llave}</p>
			<span class="breb__copy">
				<Button variant="secondary" size="sm" inline type="button" data-copy={llave}>Copiar</Button>
			</span>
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

		@container (width >= 1024px) {
			max-width: 360px;
		}
	}

	@media print {
		.breb__copy {
			display: none;
		}
	}

	.breb__key {
		margin: 0;
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		overflow-wrap: anywhere;
	}
</style>
