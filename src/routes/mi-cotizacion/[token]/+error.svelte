<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>Banquetes Consuelo C</title>
</svelte:head>

<h1 class="unavailable">{page.error?.message}</h1>

{#if page.error?.renewHref}
	<div class="renew">
		<Button href={page.error.renewHref} target="_blank" rel="noopener">
			Pedir una nueva por WhatsApp
		</Button>
	</div>
{/if}

<style>
	.unavailable {
		margin: 48px 0 0;
		font-family: var(--font-serif);
		font-size: var(--text-2xl);
		font-weight: 600;
		text-align: center;
		text-wrap: balance;
	}

	.renew {
		display: flex;
		justify-content: center;
		margin-top: var(--space-12);
	}
</style>
