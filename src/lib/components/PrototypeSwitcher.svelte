<script lang="ts">
	// PROTOTYPE (#1330): throwaway variant switcher, never merged. Renders on the server too,
	// so it works on the client pages (csr = false): plain links and a [data-proto] marker.
	import { dev } from '$app/environment';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import '#lib/prototype-1330.css';

	interface Props {
		prefix: string;
		variants: { key: string; name: string }[];
	}

	let { prefix, variants }: Props = $props();

	const current = $derived(page.url.searchParams.get('variant') ?? 'Hoy');
	const index = $derived(
		Math.max(
			0,
			variants.findIndex(({ key }) => key === current)
		)
	);

	function href(step: number): string {
		const next = variants[(index + step + variants.length) % variants.length].key;
		const url = new URL(page.url);
		url.searchParams.set('variant', next);
		return url.pathname + url.search;
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, [contenteditable]')) return;
		if ('ArrowLeft' === event.key)
			goto(href(-1), { replaceState: true, noScroll: true, keepFocus: true });
		if ('ArrowRight' === event.key)
			goto(href(1), { replaceState: true, noScroll: true, keepFocus: true });
	}
</script>

<svelte:window {onkeydown} />

<span hidden data-proto="{prefix}-{variants[index].key}"></span>

{#if dev}
	<div class="proto-switcher">
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
		<a
			href={href(-1)}
			data-sveltekit-replacestate
			data-sveltekit-noscroll
			aria-label="Previous variant"
		>
			‹
		</a>
		<span>{variants[index].key} ({variants[index].name})</span>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
		<a href={href(1)} data-sveltekit-replacestate data-sveltekit-noscroll aria-label="Next variant">
			›
		</a>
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
		font:
			600 12px/1 system-ui,
			sans-serif;
		color: #fff;
		white-space: nowrap;
		background: #e0218a;
		border-radius: 999px;
		box-shadow: 0 4px 14px rgb(0 0 0 / 35%);
		transform: translateX(-50%);
	}

	.proto-switcher a {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		font-size: 18px;
		color: #fff;
		text-decoration: none;
		background: rgb(255 255 255 / 18%);
		border-radius: 50%;
	}
</style>
