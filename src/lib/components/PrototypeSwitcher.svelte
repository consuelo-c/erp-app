<!-- PROTOTYPE, throwaway (ticket #965): floating variant switcher. Never merge to main. -->
<script lang="ts">
	import { dev } from '$app/environment';
	import { goto } from '$app/navigation';

	let {
		variants,
		current,
		hasQr
	}: { variants: { key: string; name: string }[]; current: string; hasQr: boolean } = $props();

	const index = $derived(
		Math.max(
			0,
			variants.findIndex(({ key }) => key === current)
		)
	);

	function go(params: Record<string, string>) {
		const url = new URL(window.location.href);
		for (const [key, value] of Object.entries(params)) {
			url.searchParams.set(key, value);
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}

	function step(by: number) {
		go({ variant: variants[(index + by + variants.length) % variants.length].key });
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
	<div class="prototype-switcher">
		<button type="button" onclick={() => step(-1)}>←</button>
		<span>{variants[index].key} ({variants[index].name})</span>
		<button type="button" onclick={() => step(1)}>→</button>
		<button type="button" onclick={() => go({ qr: hasQr ? '0' : '1' })}>
			{hasQr ? 'Con QR' : 'Solo llave'}
		</button>
	</div>
{/if}

<style>
	.prototype-switcher {
		position: fixed;
		bottom: 16px;
		left: 50%;
		z-index: 1000;
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 8px 16px;
		font: 600 14px system-ui;
		color: #fff;
		background: #111;
		border-radius: 999px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 40%);
		transform: translateX(-50%);
	}

	.prototype-switcher button {
		padding: 2px 10px;
		font: inherit;
		color: #111;
		cursor: pointer;
		background: #ff0;
		border: 0;
		border-radius: 999px;
	}

	@media print {
		.prototype-switcher {
			display: none;
		}
	}
</style>
