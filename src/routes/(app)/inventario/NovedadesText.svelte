<script lang="ts">
	import { formatInteger } from '#lib/format.ts';
	import { NOVEDAD_KIND_LABELS } from '#lib/labels.ts';
	import type { Novedades } from '#lib/server/services/inventory.ts';

	let { novedades }: { novedades: Novedades } = $props();

	const kinds = $derived(
		(Object.keys(NOVEDAD_KIND_LABELS) as (keyof Novedades)[]).filter(
			(kind) => 0 !== novedades[kind]
		)
	);
</script>

{#if 0 === kinds.length}
	0
{:else}
	{kinds
		.map((kind) => `${formatInteger(novedades[kind])} ${NOVEDAD_KIND_LABELS[kind]}`)
		.join(' · ')}
{/if}
