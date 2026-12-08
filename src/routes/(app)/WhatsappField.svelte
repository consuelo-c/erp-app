<script lang="ts">
	import { resolve } from '$app/paths';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import type { ContactMatch } from '$lib/server/services/contacts';
	import { formatWhatsapp, normalizeWhatsapp } from '$lib/whatsapp';
	import ContactMatches from './ContactMatches.svelte';

	// «Usuario de WhatsApp» on the contact and employee forms, and «Cliente nuevo» on the order and
	// quote forms: optional, shown with its `@`. Once typed, it warns when another contact has it,
	// and the save still goes through: it's no key.
	interface Props {
		/** What the field shows: the saved username with its `@`, or what was typed. */
		value: string;
		/** The contact being edited, whose own username doesn't count; null for a new one. */
		exceptId: number | null;
		label?: string;
		error?: string;
		/** The hint when there's no warning: «Cambió al escoger a …» on the order and quote forms. */
		note?: string;
		/** Off when the value is a picked contact's own: only a new contact's is checked. */
		checksOwner?: boolean;
		/** On where a contact is being created: the warning then advises opening the owner instead. */
		creating?: boolean;
		/** Typing in the field, as the order and quote forms clear their note. */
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

	// A valid username reads with its `@` once typed; anything not valid stays as typed.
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
		const response = await fetch(`${resolve('/contactos/usuario')}?${query}`);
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
