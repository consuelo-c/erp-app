<!-- PROTOTYPE, throwaway (#1231). Never merge to main. -->
<script lang="ts">
	/* eslint-disable -- throwaway prototype (#1231) */
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	let { variants }: { variants: { key: string; name: string }[] } = $props();

	const current = $derived(page.url.searchParams.get('variant') ?? variants[0].key);
	const index = $derived(Math.max(0, variants.findIndex((option) => option.key === current)));

	function go(step: number) {
		const next = variants[(index + step + variants.length) % variants.length];
		const url = new URL(page.url.href);
		url.searchParams.set('variant', next.key);
		goto(url, { replace: true });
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

{#if import.meta.env.DEV && 1 < variants.length}
	<div class="switcher">
		<button type="button" onclick={() => go(-1)} aria-label="Previous variant">←</button>
		<span>{variants[index].key} ({variants[index].name})</span>
		<button type="button" onclick={() => go(1)} aria-label="Next variant">→</button>
	</div>
{/if}

<style>
	/* stylelint-disable */
	.switcher {
		position: fixed;
		top: 8px;
		left: 50%;
		z-index: 100;
		display: flex;
		gap: 8px;
		align-items: center;
		padding: 6px 10px;
		font:
			600 12px/1 ui-monospace,
			monospace;
		color: #fff;
		white-space: nowrap;
		background: #7c3aed;
		border-radius: 999px;
		box-shadow: 0 6px 20px rgb(0 0 0 / 30%);
		transform: translateX(-50%);
	}

	.switcher button {
		width: 28px;
		height: 28px;
		font: inherit;
		color: #fff;
		cursor: pointer;
		background: rgb(255 255 255 / 15%);
		border: 0;
		border-radius: 999px;
	}
</style>
