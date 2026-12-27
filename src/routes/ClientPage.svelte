<script lang="ts">
	import type { Snippet } from 'svelte';
	import WhatsAppButton from '#lib/components/WhatsAppButton.svelte';

	let { whatsAppHref, children }: { whatsAppHref: string; children: Snippet } = $props();
</script>

<main class="client-page">
	<img class="client-page__logo" src="/banquetes-consuelo-c-logo.svg" alt="Banquetes Consuelo C" />
	<div class="client-page__content">{@render children()}</div>
</main>

<WhatsAppButton href={whatsAppHref} />

<style>
	.client-page {
		box-sizing: border-box;
		max-width: 640px;
		padding: var(--screen-header-top) var(--screen-pad-x) 124px;
		margin: 0 auto;
	}

	.client-page__logo {
		display: block;
		width: 180px;
		margin: 0 auto;
	}

	/* The button (44px) and its gap (8px), while it sits over the column: below 640px plus twice its offset from the screen edge (20px + 44px + 8px) */
	@container (width < 744px) {
		.client-page__content {
			padding-right: 52px;
		}
	}

	@container (width >= 1024px) {
		.client-page {
			padding-top: 64px;
		}

		.client-page__logo {
			width: 220px;
		}
	}
</style>
