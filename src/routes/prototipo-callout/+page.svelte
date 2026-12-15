<!-- PROTOTYPE (#1093), throwaway: never merge. The callout variants without login or data. -->
<script lang="ts">
	import Field from '$lib/components/Field.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Select from '$lib/components/Select.svelte';
	import { FRANJA_LABELS, FRANJAS } from '$lib/franja';
	import PrototypeCallout from '../(app)/pedidos/PrototypeCallout.svelte';
	import PrototypeSwitcher from '../(app)/pedidos/PrototypeSwitcher.svelte';
</script>

<PrototypeSwitcher />

<main>
	<Notice tone="info">
		Desde la cotización <b>#1</b>. FALTAN LAS HORAS
		<PrototypeCallout label="Qué se copió">
			Se copiaron el cliente, las líneas con sus precios, los días, el descuento, el transporte y
			las notas. La entrega y la recogida salen de la fecha del evento; faltan las horas.
		</PrototypeCallout>
	</Notice>

	{#each ['Entrega', 'Recogida'] as trip (trip)}
		<section>
			<h2 class="section-title">{trip}</h2>
			<div class="franja">
				<Field label="Franja" id={trip}>
					<Select id={trip}>
						<option value="">Escoge la franja</option>
						{#each FRANJAS as franja (franja)}
							<option value={franja}>{FRANJA_LABELS[franja]}</option>
						{/each}
					</Select>
				</Field>
				<PrototypeCallout label="La franja">
					La hora exacta la pone el conductor en Despachos. Aquí solo se escoge si es por la mañana
					o por la tarde.
				</PrototypeCallout>
			</div>
		</section>
	{/each}
</main>

<style>
	main {
		display: grid;
		gap: 48px;
		max-width: 720px;
		padding: 56px 20px 160px;
		margin: 0 auto;
	}

	.franja {
		position: relative;
	}

	.franja > :global([data-proto-anchor]) {
		position: absolute;
		top: -4px;
		left: 46px;
	}
</style>
