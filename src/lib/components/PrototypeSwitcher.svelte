<!-- PROTOTYPE: throwaway variant switcher, never merged (prototype/* branch only). -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/env';

	interface Props {
		variants: { key: string; name: string }[];
		current: string;
	}

	let { variants, current }: Props = $props();

	const index = $derived(Math.max(0, variants.findIndex(({ key }) => key === current)));

	function go(step: number) {
		const next = variants[(index + step + variants.length) % variants.length];
		const url = new URL(page.url);
		url.searchParams.set('variant', next.key);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype
		goto(url, { replace: true, reset: false });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, select, [contenteditable]')) return;
		if ('ArrowLeft' === event.key) go(-1);
		if ('ArrowRight' === event.key) go(1);
	}
</script>

<svelte:window {onkeydown} />

{#if dev}
	<div class="prototype-switcher">
		<button type="button" onclick={() => go(-1)} aria-label="Anterior">←</button>
		<span>{variants[index].key} ({variants[index].name})</span>
		<button type="button" onclick={() => go(1)} aria-label="Siguiente">→</button>
	</div>
{/if}

<style>
	.prototype-switcher {
		position: fixed;
		bottom: 16px;
		left: 50%;
		z-index: 9999;
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 6px 10px;
		font: 600 14px/1 system-ui;
		color: #fff;
		background: #111;
		border-radius: 999px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 35%);
		transform: translateX(-50%);
	}

	.prototype-switcher button {
		padding: 6px 10px;
		font: inherit;
		color: #fff;
		cursor: pointer;
		background: #333;
		border: 0;
		border-radius: 999px;
	}
</style>
