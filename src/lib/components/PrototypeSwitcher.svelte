<script lang="ts">
	// PROTOTYPE (#806), throwaway: cycles `?variant=` on the page. Dev builds only.
	import { dev } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	let { variants }: { variants: Record<string, string> } = $props();

	const keys = $derived(Object.keys(variants));
	const current = $derived(page.url.searchParams.get('variant') ?? keys[0]);

	function step(by: number) {
		const index = (keys.indexOf(current) + by + keys.length) % keys.length;
		const url = new URL(page.url);
		url.searchParams.set('variant', keys[index]);
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, [contenteditable]')) {
			return;
		}
		if ('ArrowLeft' === event.key) {
			step(-1);
		}
		if ('ArrowRight' === event.key) {
			step(1);
		}
	}
</script>

<svelte:window {onkeydown} />

{#if dev}
	<div class="proto">
		<button type="button" onclick={() => step(-1)}>←</button>
		<span>{current} ({variants[current]})</span>
		<button type="button" onclick={() => step(1)}>→</button>
	</div>
{/if}

<style>
	.proto {
		position: fixed;
		bottom: 90px;
		left: 50%;
		z-index: 100;
		display: flex;
		gap: 8px;
		align-items: center;
		padding: 6px 10px;
		font: 600 12px/1 monospace;
		color: #fff;
		background: #c026d3;
		border-radius: 999px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 30%);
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
