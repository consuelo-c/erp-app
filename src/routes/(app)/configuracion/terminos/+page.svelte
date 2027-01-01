<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { TERMS_MAX_LENGTH } from '#lib/settings.ts';
	import MarkdownEditor from '../MarkdownEditor.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Editar términos y condiciones · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Términos" />
	{/snippet}

	<MarkdownEditor
		id="terms"
		label="Términos y condiciones del pedido"
		placeholder="Escribe los términos y condiciones que el cliente ve en su pedido. Vacío, no se muestran"
		heading="Título"
		maxLength={TERMS_MAX_LENGTH}
		text={form?.text ?? data.text}
		error={form?.message}
	>
		{#snippet notice()}
			{#if form?.saved}
				<Notice tone="success">Términos guardados con éxito</Notice>
			{/if}
		{/snippet}
	</MarkdownEditor>
</Screen>
