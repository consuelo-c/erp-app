<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { findPageLabel } from '#lib/navigation.ts';

	const isForbidden = $derived(403 === page.status);
	const isOffline = $derived(503 === page.status);
	const title = $derived.by(() => {
		if (isForbidden) {
			return findPageLabel(page.url.pathname) ?? 'Acceso restringido';
		}
		return isOffline ? 'Sin señal' : 'Error';
	});
</script>

<svelte:head>
	<title>{title} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader {title} backHref={resolve('/(app)/despachos')} />
	{/snippet}

	{#if isForbidden}
		<Notice tone="info">No tienes permiso para esta sección</Notice>
	{:else if isOffline}
		<Notice tone="info">{page.error?.message}</Notice>
	{:else}
		<Notice tone="error">{page.error?.message}</Notice>
	{/if}
</Screen>
