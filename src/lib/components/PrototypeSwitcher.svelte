<script lang="ts">
	// PROTOTYPE (#1316): throwaway variant switcher, never merged.
	import { dev } from '$app/environment';
	import { replaceState } from '$app/navigation';

	interface Props {
		variants: { key: string; name: string }[];
		current: string;
		onchange: (key: string) => void;
	}

	let { variants, current, onchange }: Props = $props();

	const index = $derived(Math.max(0, variants.findIndex(({ key }) => key === current)));

	function go(step: number) {
		const next = variants[(index + step + variants.length) % variants.length].key;
		const url = new URL(location.href);
		url.searchParams.set('variant', next);
		replaceState(url, {});
		onchange(next);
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
	<div class="proto-switcher">
		<button type="button" onclick={() => go(-1)} aria-label="Previous variant">‹</button>
		<span>{variants[index].key} ({variants[index].name})</span>
		<button type="button" onclick={() => go(1)} aria-label="Next variant">›</button>
	</div>
{/if}

<style>
	.proto-switcher {
		position: fixed;
		top: 8px;
		left: 50%;
		z-index: 1000;
		display: flex;
		gap: 8px;
		align-items: center;
		padding: 4px 6px;
		font: 600 12px/1 system-ui, sans-serif;
		color: #fff;
		white-space: nowrap;
		background: #e0218a;
		border-radius: 999px;
		box-shadow: 0 4px 14px rgb(0 0 0 / 35%);
		transform: translateX(-50%);
	}

	.proto-switcher button {
		width: 28px;
		height: 28px;
		font-size: 18px;
		color: #fff;
		cursor: pointer;
		background: rgb(255 255 255 / 18%);
		border: 0;
		border-radius: 50%;
	}
</style>
