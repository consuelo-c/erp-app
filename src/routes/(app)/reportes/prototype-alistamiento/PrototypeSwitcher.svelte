<script lang="ts">
	// PROTOTYPE (#834), throwaway: flips `?variant=`; hidden outside dev.
	import { dev } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	let { variants }: { variants: { key: string; name: string }[] } = $props();

	const current = $derived(page.url.searchParams.get('variant') ?? variants[0].key);
	const index = $derived(
		Math.max(
			0,
			variants.findIndex(({ key }) => key === current)
		)
	);

	function go(step: number) {
		const next = variants[(index + step + variants.length) % variants.length];
		const url = new URL(page.url);
		url.searchParams.set('variant', next.key);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- throwaway prototype
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, [contenteditable]')) {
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
		padding: 6px 12px;
		font: 600 13px/1 system-ui;
		color: #fff;
		background: #111;
		border-radius: 999px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 35%);
		transform: translateX(-50%);
	}

	button {
		padding: 4px 8px;
		font: inherit;
		color: inherit;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>
