<!-- PROTOTYPE (#1097), throwaway: never merge. Three product selectors, ?variant=A|B|C, no login. -->
<script lang="ts">
	import type { FormLine } from '$lib/priced-draft';
	import type { CatalogProduct } from '$lib/server/services/products';
	import OrderLines from '../(app)/pedidos/OrderLines.svelte';
	import SelectorSwitcher from '../(app)/pedidos/SelectorSwitcher.svelte';
	import { parsePesos, parseQuantity } from '$lib/payroll';

	const names = [
		'Silla Tiffany blanca',
		'Silla Tiffany dorada',
		'Silla plástica blanca',
		'Silla infantil',
		'Mesa redonda 10 puestos',
		'Mesa rectangular',
		'Mesa infantil',
		'Mantel blanco redondo',
		'Mantel negro rectangular',
		'Camino de mesa dorado',
		'Copa de vino',
		'Copa de agua',
		'Copa de champaña',
		'Plato base dorado',
		'Plato fuerte',
		'Plato de postre',
		'Cuchara de mesa',
		'Tenedor de mesa',
		'Cuchillo de mesa',
		'Carpa 6 × 6',
		'Carpa 3 × 3',
		'Samovar',
		'Nevera de icopor',
		'Greca 60 tintos'
	];
	const products = names.map((name, index) => ({
		id: index + 1,
		name,
		category: null,
		variantGroup: null,
		variantName: null,
		rentalPrice: 800 + index * 700,
		totalQuantity: 40 + index * 5
	})) as unknown as CatalogProduct[];
	const availability = new Map(products.map(({ id, totalQuantity }) => [id, totalQuantity - 12]));

	let lines = $state<FormLine[]>([
		{ productId: 1, name: names[0]!, listPrice: 800, qty: '20', unitPrice: '$800' }
	]);
	const lineTotals = $derived(
		lines.map((line) => (parseQuantity(line.qty) || 0) * (parsePesos(line.unitPrice) || 0))
	);
</script>

<SelectorSwitcher />

<div class="proto-shell">
	<main>
		<h1>Nuevo pedido</h1>
		<OrderLines
			bind:lines
			{products}
			{availability}
			rangeLabel="18 al 20 dic"
			rentalDays={1}
			{lineTotals}
			errorOf={() => undefined}
		/>
	</main>
</div>

<style>
	.proto-shell {
		container-type: inline-size;
	}

	main {
		max-width: 1100px;
		padding: 24px 20px 60vh;
		margin: 0 auto;
	}
</style>
