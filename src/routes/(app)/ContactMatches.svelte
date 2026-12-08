<script module lang="ts">
	import { resolve } from '$app/paths';
	import type { ContactMatch } from '$lib/server/services/contacts';

	/** The contacts that look like the one being typed: `nombre` by name, `telefono` by phone. */
	export async function findSimilar(
		by: 'nombre' | 'telefono',
		typed: string
	): Promise<ContactMatch[]> {
		const response = await fetch(
			`${resolve('/contactos/parecidos')}?${new URLSearchParams({ [by]: typed })}`
		);
		if (!response.ok) {
			return [];
		}
		const found = (await response.json()) as { byName: ContactMatch[]; byPhone: ContactMatch[] };
		return 'nombre' === by ? found.byName : found.byPhone;
	}
</script>

<script lang="ts">
	// The warning under «Nombre», «Teléfono» or «Usuario de WhatsApp»: the contact may already
	// exist. It never stops a save. Only while creating one is opening the match the way out.
	let {
		heading,
		matches,
		creating = true
	}: { heading: string; matches: ContactMatch[]; creating?: boolean } = $props();
</script>

<span class="warning">
	{heading}
	{#each matches as match (match.id)}
		<a class="match" href={resolve('/(app)/contactos/[id]', { id: String(match.id) })}
			>{match.fullName}</a
		>
	{/each}
	{#if creating}
		<span class="after">Si es el mismo cliente, ábrelo y edítalo en vez de crear otro.</span>
	{/if}
</span>

<style>
	.warning {
		font-style: normal;
		font-weight: var(--weight-semibold);
		color: var(--warning-fg);
	}

	/* One per line: the hint is a paragraph, which can't hold a list. */
	.match,
	.after {
		display: block;
	}

	.match {
		margin-top: var(--space-2);
	}

	.after {
		margin-top: var(--space-3);
		font-weight: var(--weight-regular);
	}
</style>
