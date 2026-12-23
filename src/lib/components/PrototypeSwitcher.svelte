<!-- PROTOTYPE, throwaway (#1213). Never merge to main. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	interface Props {
		variants: { key: string; name: string }[];
		current: string;
	}

	let { variants, current }: Props = $props();

	const index = $derived(
		Math.max(
			0,
			variants.findIndex((option) => option.key === current)
		)
	);

	function go(step: number) {
		const next = variants[(index + step + variants.length) % variants.length];
		const url = new URL(page.url.href);
		url.searchParams.set('variant', next.key);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- throwaway prototype
		goto(url, { replaceState: true });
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

{#if import.meta.env.DEV}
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
		bottom: 16px;
		left: 50%;
		z-index: 100;
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 8px 12px;
		font:
			600 14px/1 ui-monospace,
			monospace;
		color: #fff;
		background: #7c3aed;
		border-radius: 999px;
		box-shadow: 0 6px 20px rgb(0 0 0 / 30%);
		transform: translateX(-50%);
	}

	.switcher button {
		width: 32px;
		height: 32px;
		font: inherit;
		color: #fff;
		cursor: pointer;
		background: rgb(255 255 255 / 15%);
		border: 0;
		border-radius: 999px;
	}
</style>
