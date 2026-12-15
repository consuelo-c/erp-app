<!--
	PROTOTYPE (#1093), throwaway: never merge.
	Variants A, B and C, and the chosen D (B's card, A's hover), of the help callout beside its ⓘ, switchable via ?variant=, on the order form
	(/pedidos/nuevo?cotizacion=1): in the conversion notice and beside each «Franja».
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import { prototype } from './prototype-variant.svelte';

	interface Props {
		label: string;
		children: Snippet;
	}

	let { label, children }: Props = $props();

	const GAP = 10;
	const EDGE = 12;
	const id = $props.id();
	const variant = $derived(prototype.variant);
	const isCard = $derived('B' === variant || 'D' === variant);
	const opensOnHover = $derived('A' === variant || 'D' === variant);

	let panel = $state<HTMLElement>();
	let isOpen = $state(false);
	let isPinned = false;
	let closing: ReturnType<typeof setTimeout> | undefined;
	let spot = $state({ side: 'bottom', left: 0, top: 0, arrow: 0 });

	const clamp = (value: number, low: number, high: number) =>
		Math.max(low, Math.min(value, Math.max(low, high)));

	// eslint-disable-next-line complexity -- PROTOTYPE (#1093), throwaway
	function place() {
		const anchor = document.getElementById(`${id}-anchor`);
		if (!anchor || !panel || 'C' === variant) {
			return;
		}
		const icon = (anchor.querySelector('svg') ?? anchor).getBoundingClientRect();
		const width = panel.offsetWidth;
		const height = panel.offsetHeight;
		const screenWidth = document.documentElement.clientWidth;
		const screenHeight = window.innerHeight;
		const middleX = icon.left + icon.width / 2;
		const middleY = icon.top + icon.height / 2;

		if (isCard && icon.right + GAP + width + EDGE <= screenWidth) {
			const top = clamp(middleY - 28, EDGE, screenHeight - height - EDGE);
			spot = { side: 'right', left: icon.right + GAP, top, arrow: middleY - top };
			return;
		}
		const left = clamp(middleX - width / 2, EDGE, screenWidth - width - EDGE);
		const fitsAbove = icon.top - GAP - height >= EDGE;
		const fitsBelow = icon.bottom + GAP + height + EDGE <= screenHeight;
		const isAbove = 'A' === variant ? fitsAbove : fitsAbove && !fitsBelow;
		spot = {
			side: isAbove ? 'top' : 'bottom',
			left,
			top: isAbove ? icon.top - GAP - height : icon.bottom + GAP,
			arrow: middleX - left
		};
	}

	function hoverIn(event: PointerEvent) {
		if (!opensOnHover || 'mouse' !== event.pointerType) {
			return;
		}
		clearTimeout(closing);
		if (!isOpen) {
			isPinned = false;
			panel?.showPopover();
		}
	}

	function hoverOut(event: PointerEvent) {
		if (!opensOnHover || 'mouse' !== event.pointerType || isPinned) {
			return;
		}
		closing = setTimeout(() => panel?.hidePopover(), 200);
	}

	function press(event: MouseEvent) {
		if ('C' === variant) {
			isOpen = !isOpen;
		} else if (isOpen && !isPinned && opensOnHover) {
			event.preventDefault();
			isPinned = true;
		} else {
			isPinned = true;
		}
	}

	function toggled(event: ToggleEvent) {
		isOpen = 'open' === event.newState;
		if (isOpen) {
			place();
		} else {
			isPinned = false;
		}
	}

	$effect(() => {
		void variant;
		return () => {
			isOpen = false;
			isPinned = false;
		};
	});
</script>

<svelte:window onscrollcapture={() => isOpen && place()} onresize={() => isOpen && place()} />

{#key variant}
	<IconButton
		icon="info"
		{label}
		id="{id}-anchor"
		data-proto-anchor
		style="display: inline-flex; vertical-align: middle"
		popovertarget={'C' === variant ? undefined : id}
		aria-expanded={isOpen}
		onclick={press}
		onpointerenter={hoverIn}
		onpointerleave={hoverOut}
	/>

	{#if 'C' === variant}
		{#if isOpen}
			<div
				class="inline"
				{@attach (node) => {
					const icon = document
						.getElementById(`${id}-anchor`)
						?.querySelector('svg')
						?.getBoundingClientRect();
					if (icon) {
						const left = icon.left + icon.width / 2 - node.getBoundingClientRect().left;
						node.style.setProperty('--arrow', `${left}px`);
					}
				}}
			>
				{@render children()}
			</div>
		{/if}
	{:else}
		<div
			{id}
			bind:this={panel}
			class={['float', isCard ? 'float--card' : 'float--bubble', `float--${spot.side}`]}
			style=" top: {spot.top}px;left: {spot.left}px;

 --arrow: {spot.arrow}px"
			popover="auto"
			role={'A' === variant ? 'tooltip' : 'dialog'}
			aria-label={label}
			ontoggle={toggled}
			onpointerenter={hoverIn}
			onpointerleave={hoverOut}
		>
			{#if isCard}
				<div class="head">
					<strong>{label}</strong>
					<button type="button" aria-label="Cerrar" onclick={() => panel?.hidePopover()}>×</button>
				</div>
			{/if}
			{@render children()}
		</div>
	{/if}
{/key}

<style>
	.float {
		position: fixed;
		inset: auto;
		box-sizing: border-box;
		width: max-content;
		margin: 0;
		overflow: visible;
		font: var(--weight-regular) var(--text-sm) / 1.45 var(--font-sans);
		text-align: left;
	}

	.float::before {
		position: absolute;
		width: 12px;
		height: 12px;
		content: '';
		background: inherit;
		border: inherit;
		transform: rotate(45deg);
	}

	.float--bottom::before {
		top: -7px;
		left: calc(var(--arrow) - 6px);
		border-right: 0;
		border-bottom: 0;
	}

	.float--top::before {
		bottom: -7px;
		left: calc(var(--arrow) - 6px);
		border-top: 0;
		border-left: 0;
	}

	.float--right::before {
		top: calc(var(--arrow) - 6px);
		left: -7px;
		border-top: 0;
		border-right: 0;
	}

	.float--bubble {
		max-width: min(17rem, calc(100vw - 24px));
		padding: var(--space-5) var(--space-6);
		color: #fff;
		background: var(--neutral-900);
		border: 0 solid var(--neutral-900);
		border-radius: var(--radius-md);
	}

	.float--card {
		width: min(22rem, calc(100vw - 24px));
		padding: var(--space-4) var(--space-8) var(--space-8);
		font-size: var(--text-md);
		color: var(--text-body);
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-dialog);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: var(--text-base);
	}

	.head button {
		min-width: 48px;
		min-height: 48px;
		margin-right: -16px;
		font-size: 24px;
		color: inherit;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.inline {
		position: relative;
		padding: var(--space-5) var(--space-6);
		margin-top: var(--space-5);
		font: var(--weight-regular) var(--text-sm) / 1.45 var(--font-sans);
		color: var(--text-body);
		background: var(--surface-highlight);
		border: var(--border-w) solid var(--border-accent);
		border-radius: var(--radius-md);
	}

	.inline::before {
		position: absolute;
		top: -7px;
		left: calc(var(--arrow) - 6px);
		width: 12px;
		height: 12px;
		content: '';
		background: inherit;
		border: inherit;
		border-right: 0;
		border-bottom: 0;
		transform: rotate(45deg);
	}
</style>
