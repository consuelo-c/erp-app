<script lang="ts">
	// PROTOTYPE (#886), throwaway: cycles `?variant=`, keeping the other params. Dev builds only.
	import { goto } from '$app/navigation';
	import { dev } from '$app/environment';

	let {
		variants,
		names,
		current
	}: { variants: string[]; names: Record<string, string>; current: string } = $props();

	function step(by: number) {
		const index = (variants.indexOf(current) + by + variants.length) % variants.length;
		const url = new URL(window.location.href);
		url.searchParams.set('variant', variants[index]);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, select, [contenteditable]')) {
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
	<div class="switcher">
		<button type="button" onclick={() => step(-1)}>←</button>
		<span>{current} ({names[current]})</span>
		<button type="button" onclick={() => step(1)}>→</button>
	</div>
{/if}

<style>
	.switcher {
		position: fixed;
		bottom: 5rem;
		left: 50%;
		z-index: 100;
		display: flex;
		gap: 0.75rem;
		align-items: center;
		padding: 0.4rem 0.9rem;
		font: 600 14px system-ui;
		color: #fff;
		background: #111;
		border-radius: 999px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 30%);
		transform: translateX(-50%);
	}

	button {
		font: inherit;
		color: inherit;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>
