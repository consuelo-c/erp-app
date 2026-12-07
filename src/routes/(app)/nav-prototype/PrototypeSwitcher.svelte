<script lang="ts">
	// PROTOTYPE for #864, throwaway: the floating ‹ A › bar that cycles ?nav=.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { VARIANTS, type NavVariant } from './variants';

	let { current }: { current: NavVariant } = $props();

	function go(step: number) {
		const index = VARIANTS.indexOf(current);
		const next = VARIANTS[(index + step + VARIANTS.length) % VARIANTS.length];
		const url = new URL(page.url);
		url.searchParams.set('nav', next.key);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- PROTOTYPE
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, select, [contenteditable]')) {
			return;
		}
		if ('ArrowLeft' === event.key) {
			go(-1);
		}
		if ('ArrowRight' === event.key) {
			go(1);
		}
	}
</script>

<svelte:window {onkeydown} />

{#if import.meta.env.DEV}
	<div class="switcher">
		<button type="button" onclick={() => go(-1)} aria-label="Anterior">‹</button>
		<span><b>{current.key}</b> {current.name}</span>
		<button type="button" onclick={() => go(1)} aria-label="Siguiente">›</button>
	</div>
{/if}

<style>
	.switcher {
		position: fixed;
		top: 8px;
		left: 50%;
		z-index: 1000;
		display: flex;
		gap: 8px;
		align-items: center;
		max-width: 92vw;
		padding: 4px 8px;
		font: 12px/1.2 system-ui;
		color: #fff;
		background: #c2185b;
		border-radius: 999px;
		box-shadow: 0 2px 8px rgb(0 0 0 / 40%);
		transform: translateX(-50%);
	}

	button {
		font-size: 18px;
		color: #fff;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>
