<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { clearDispatchCache } from '#lib/offline.ts';
	import Button from './Button.svelte';
	import Modal from './Modal.svelte';

	let { trigger }: { trigger: Snippet<[() => void]> } = $props();

	let open = $state(false);
	const formId = $props.id();
</script>

{@render trigger(() => (open = true))}

<form
	id={formId}
	method="POST"
	novalidate
	action={resolve('/logout')}
	hidden
	onsubmit={clearDispatchCache}
></form>

<Modal bind:open title="Cerrar sesión" body="Vas a salir de tu cuenta en este dispositivo.">
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (open = false)}>Cancelar</Button>
		<Button type="submit" form={formId}>Cerrar sesión</Button>
	{/snippet}
</Modal>
