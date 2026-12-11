<!-- PROTOTYPE (#960), throwaway: never merge. Two axes: ?variant= (title-row action) and ?search= (search button). -->
<script lang="ts">
	import { dev } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	interface Axis {
		param: string;
		keys: string[];
		names: Record<string, string>;
	}

	let { axes }: { axes: Axis[] } = $props();

	function current(axis: Axis): string {
		return page.url.searchParams.get(axis.param) ?? axis.keys[0];
	}

	function cycle(axis: Axis, step: number) {
		const index = axis.keys.indexOf(current(axis));
		const next = axis.keys[(index + step + axis.keys.length) % axis.keys.length];
		const url = new URL(page.url);
		url.searchParams.set(axis.param, next);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype
		goto(url, { replaceState: true, keepFocus: true, noScroll: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, select, [contenteditable]')) {
			return;
		}
		const axis = axes[event.shiftKey ? 1 : 0];
		if (!axis) {
			return;
		}
		if ('ArrowLeft' === event.key) {
			cycle(axis, -1);
		}
		if ('ArrowRight' === event.key) {
			cycle(axis, 1);
		}
	}
</script>

<svelte:window {onkeydown} />

{#if dev}
	<div class="proto-bar">
		{#each axes as axis (axis.param)}
			<div class="proto-bar__axis">
				<button type="button" onclick={() => cycle(axis, -1)}>←</button>
				<span>{axis.param}={current(axis)} ({axis.names[current(axis)]})</span>
				<button type="button" onclick={() => cycle(axis, 1)}>→</button>
			</div>
		{/each}
		<small>← → title action · shift + ← → search</small>
	</div>
{/if}

<style>
	.proto-bar {
		position: fixed;
		bottom: 5.5rem;
		left: 50%;
		z-index: 1000;
		display: flex;
		flex-direction: column;
		gap: 4px;
		align-items: center;
		padding: 8px 14px;
		font:
			13px/1.3 system-ui,
			sans-serif;
		color: #fff;
		background: #6d28d9;
		border-radius: 14px;
		box-shadow: 0 6px 20px rgb(0 0 0 / 35%);
		transform: translateX(-50%);
	}

	.proto-bar__axis {
		display: flex;
		gap: 8px;
		align-items: center;
		white-space: nowrap;
	}

	.proto-bar button {
		padding: 2px 10px;
		color: #6d28d9;
		cursor: pointer;
		background: #fff;
		border: 0;
		border-radius: 999px;
	}

	small {
		opacity: 0.8;
	}
</style>
