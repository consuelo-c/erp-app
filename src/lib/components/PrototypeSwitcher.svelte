<!-- PROTOTYPE switcher: dev only, never merged. -->
<script lang="ts">
	import { dev } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	interface Props {
		variants: { key: string; name: string }[];
		current: string;
	}

	let { variants, current }: Props = $props();

	const index = $derived(Math.max(0, variants.findIndex((each) => each.key === current)));

	function go(step: number) {
		const next = variants[(index + step + variants.length) % variants.length];
		const url = new URL(page.url);
		url.searchParams.set('variant', next.key);
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, select, [contenteditable], dialog[open]')) {
			return;
		}
		if ('ArrowLeft' === event.key) go(-1);
		if ('ArrowRight' === event.key) go(1);
	}
</script>

<svelte:window {onkeydown} />

{#if dev}
	<div class="switcher">
		<button type="button" onclick={() => go(-1)} aria-label="Anterior">←</button>
		<span>{variants[index].key} ({variants[index].name})</span>
		<button type="button" onclick={() => go(1)} aria-label="Siguiente">→</button>
	</div>
{/if}

<style>
	.switcher {
		position: fixed;
		bottom: 88px;
		left: 50%;
		z-index: 1000;
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 6px 10px;
		font: 600 13px/1 system-ui, sans-serif;
		color: #fff;
		background: #e5007e;
		border-radius: 999px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 35%);
		transform: translateX(-50%);
	}

	button {
		padding: 4px 8px;
		font: inherit;
		color: inherit;
		cursor: pointer;
		background: rgb(255 255 255 / 20%);
		border: 0;
		border-radius: 999px;
	}
</style>
