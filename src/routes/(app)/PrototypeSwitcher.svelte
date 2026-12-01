<script lang="ts">
	/* eslint-disable -- PROTOTYPE #770, never merged */
	// PROTOTYPE (ticket #770), throwaway: never merged. Cycles `?variant=`; «Actual» is today's screen.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { dev } from '$app/environment';

	let { variants }: { variants: Record<string, string> } = $props();

	const keys = $derived(['Actual', ...Object.keys(variants)]);
	const current = $derived(page.url.searchParams.get('variant') ?? 'Actual');

	function go(step: number) {
		const index = (keys.indexOf(current) + step + keys.length) % keys.length;
		const url = new URL(page.url);
		if ('Actual' === keys[index]) url.searchParams.delete('variant');
		else url.searchParams.set('variant', keys[index]);
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, [contenteditable]')) return;
		if ('ArrowLeft' === event.key) go(-1);
		if ('ArrowRight' === event.key) go(1);
	}
</script>

<svelte:window {onkeydown} />

{#if dev}
	<div class="switcher">
		<button type="button" onclick={() => go(-1)}>←</button>
		<span>{current}{current in variants ? ` · ${variants[current]}` : ''}</span>
		<button type="button" onclick={() => go(1)}>→</button>
	</div>
{/if}

<style>
	.switcher {
		position: fixed;
		bottom: 16px;
		left: 50%;
		z-index: 100;
		display: flex;
		gap: 10px;
		align-items: center;
		max-width: 94vw;
		padding: 6px 10px;
		font-size: 13px;
		color: #fff;
		background: #c026d3;
		border-radius: 999px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 30%);
		transform: translateX(-50%);
	}

	button {
		width: 30px;
		height: 30px;
		font-size: 16px;
		color: #fff;
		cursor: pointer;
		background: rgb(255 255 255 / 20%);
		border: 0;
		border-radius: 50%;
	}
</style>
