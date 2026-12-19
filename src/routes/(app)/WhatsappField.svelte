<script lang="ts">
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import type { ContactMatch } from '#lib/server/services/contacts.ts';
	import { formatWhatsapp, normalizeWhatsapp } from '#lib/whatsapp.ts';
	import ContactMatches from './ContactMatches.svelte';

	interface Props {
		value: string;
		exceptId: number | null;
		label?: string;
		error?: string;
		note?: string;
		checksOwner?: boolean;
		creating?: boolean;
		ontype?: () => void;
	}

	let {
		value = $bindable(),
		exceptId,
		label = 'Usuario de WhatsApp (opcional)',
		error,
		note,
		checksOwner = true,
		creating = false,
		ontype
	}: Props = $props();

	let owner = $state<ContactMatch | null>(null);

	async function tidyAndCheck() {
		const username = normalizeWhatsapp(value);
		if (null === username) {
			owner = null;
			return;
		}
		value = formatWhatsapp(username);
		if (!checksOwner) {
			owner = null;
			return;
		}
		const query = new URLSearchParams({ usuario: username, contacto: String(exceptId ?? 0) });
		const response = await fetch(`${resolve('/(app)/contactos/usuario')}?${query}`);
		owner = response.ok ? ((await response.json()) as { owner: ContactMatch | null }).owner : null;
	}
</script>

<Field {label} id="whatsapp" hint={owner && checksOwner ? warning : note} {error}>
	<Input
		id="whatsapp"
		name="whatsapp"
		bind:value
		placeholder="Ej. @LuzMarinaR"
		autocomplete="off"
		autocapitalize="off"
		spellcheck="false"
		onblur={tidyAndCheck}
		oninput={() => {
			owner = null;
			ontype?.();
		}}
		aria-invalid={undefined !== error}
	/>
</Field>

{#snippet warning()}
	{#if owner}
		<ContactMatches heading="Otro contacto ya tiene este usuario:" matches={[owner]} {creating} />
	{/if}
{/snippet}
