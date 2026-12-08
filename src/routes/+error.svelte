<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
</script>

<svelte:head>
	<title>Error · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Error" backHref={resolve('/')} />
	{/snippet}

	<Notice tone="error">{page.error?.message}</Notice>
</Screen>
