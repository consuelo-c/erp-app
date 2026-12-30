<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>Banquetes Consuelo C</title>
</svelte:head>

<h1 class="unavailable">{page.error?.message}</h1>

<style>
	.unavailable {
		margin: 48px 0 0;
		font-family: var(--font-serif);
		font-size: var(--text-2xl);
		font-weight: 600;
		text-align: center;
		text-wrap: balance;
	}
</style>
