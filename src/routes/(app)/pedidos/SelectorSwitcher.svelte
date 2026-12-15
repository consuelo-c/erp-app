<!-- PROTOTYPE (#1097), throwaway: never merge. Floating bar that flips the product selector variants. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { dev } from '$app/environment';
	import { prototype, VARIANTS, type Variant } from './selector-variant.svelte';

	const keys = Object.keys(VARIANTS) as Variant[];

	function show(variant: Variant) {
		prototype.variant = variant;
		const url = new URL(location.href);
		url.searchParams.set('variant', variant);
		history.replaceState(history.state, '', url);
	}

	function cycle(step: number) {
		const index = keys.indexOf(prototype.variant) + step + keys.length;
		show(keys[index % keys.length]!);
	}

	function onkeydown(event: KeyboardEvent) {
		if ((event.target as Element).closest?.('input, textarea, select, [contenteditable]')) {
			return;
		}
		if ('ArrowLeft' === event.key) {
			cycle(-1);
		}
		if ('ArrowRight' === event.key) {
			cycle(1);
		}
	}

	onMount(() => {
		const asked = new URL(location.href).searchParams.get('variant') as Variant | null;
		if (asked && keys.includes(asked)) {
			prototype.variant = asked;
		}
	});
</script>

<svelte:window {onkeydown} />

{#if dev}
	<div class="switcher">
		<button type="button" aria-label="Variante anterior" onclick={() => cycle(-1)}>←</button>
		<span><b>{prototype.variant}</b> · {VARIANTS[prototype.variant]}</span>
		<button type="button" aria-label="Variante siguiente" onclick={() => cycle(1)}>→</button>
		<button
			type="button"
			aria-pressed={prototype.fakeKeyboard}
			title="Simular teclado"
			aria-label="Simular teclado"
			onclick={() => (prototype.fakeKeyboard = !prototype.fakeKeyboard)}
		>
			{prototype.fakeKeyboard ? '⌨✓' : '⌨'}
		</button>
	</div>
{/if}

<style>
	.switcher {
		position: fixed;
		bottom: 84px;
		left: 50%;
		z-index: 50;
		display: flex;
		gap: 8px;
		align-items: center;
		width: max-content;
		max-width: calc(100vw - 24px);
		font: 500 13px/1.3 var(--font-sans);
		color: #fff;
		background: #7c1fd1;
		border-radius: 99px;
		box-shadow: 0 4px 16px rgb(0 0 0 / 35%);
		transform: translateX(-50%);
	}

	.switcher button {
		min-width: 48px;
		min-height: 48px;
		font-size: 20px;
		color: inherit;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>
