<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconButton from './IconButton.svelte';

	interface Props {
		label: string;
		children: Snippet;
	}

	let { label, children }: Props = $props();

	const GAP = 10;
	const EDGE = 12;
	const CLOSE_DELAY = 200;
	const id = $props.id();

	let panel = $state<HTMLElement>();
	let isOpen = $state(false);
	let isPinned = false;
	let closing: ReturnType<typeof setTimeout> | undefined;
	let spot = $state({ side: 'bottom', left: 0, top: 0, arrow: 0 });

	const clamp = (value: number, low: number, high: number) =>
		Math.max(low, Math.min(value, Math.max(low, high)));

	function place() {
		const anchor = document.getElementById(`${id}-anchor`);
		if (!anchor || !panel) {
			return;
		}
		const icon = (anchor.querySelector('svg') ?? anchor).getBoundingClientRect();
		const width = panel.offsetWidth;
		const height = panel.offsetHeight;
		const screenWidth = document.documentElement.clientWidth;
		const screenHeight = window.innerHeight;
		const middleX = icon.left + icon.width / 2;
		const middleY = icon.top + icon.height / 2;

		if (icon.right + GAP + width + EDGE <= screenWidth) {
			const top = clamp(middleY - 28, EDGE, screenHeight - height - EDGE);
			spot = { side: 'right', left: icon.right + GAP, top, arrow: middleY - top };
			return;
		}
		const left = clamp(middleX - width / 2, EDGE, screenWidth - width - EDGE);
		const fitsAbove = icon.top - GAP - height >= EDGE;
		const fitsBelow = icon.bottom + GAP + height + EDGE <= screenHeight;
		const isAbove = fitsAbove && !fitsBelow;
		spot = {
			side: isAbove ? 'top' : 'bottom',
			left,
			top: isAbove ? icon.top - GAP - height : icon.bottom + GAP,
			arrow: middleX - left
		};
	}

	function hoverIn(event: PointerEvent) {
		if ('mouse' !== event.pointerType) {
			return;
		}
		clearTimeout(closing);
		if (!isOpen) {
			isPinned = false;
			panel?.showPopover();
		}
	}

	function hoverOut(event: PointerEvent) {
		if ('mouse' !== event.pointerType || isPinned) {
			return;
		}
		closing = setTimeout(() => panel?.hidePopover(), CLOSE_DELAY);
	}

	function press(event: MouseEvent) {
		if (isOpen && !isPinned) {
			event.preventDefault();
		}
		isPinned = true;
	}

	function toggled(event: ToggleEvent) {
		isOpen = 'open' === event.newState;
		if (isOpen) {
			place();
		} else {
			isPinned = false;
		}
	}
</script>

<svelte:window onscrollcapture={() => isOpen && place()} onresize={() => isOpen && place()} />

<IconButton
	icon="info"
	{label}
	id="{id}-anchor"
	style="display: inline-flex; vertical-align: middle"
	popovertarget={id}
	aria-expanded={isOpen}
	onclick={press}
	onpointerenter={hoverIn}
	onpointerleave={hoverOut}
/>

<div
	{id}
	bind:this={panel}
	class="callout callout--{spot.side}"
	style:top="{spot.top}px"
	style:left="{spot.left}px"
	style:--arrow="{spot.arrow}px"
	tabindex="-1"
	popover="auto"
	role="dialog"
	aria-label={label}
	ontoggle={toggled}
	onpointerenter={hoverIn}
	onpointerleave={hoverOut}
>
	<div class="callout__head">
		<strong>{label}</strong>
		<button type="button" aria-label="Cerrar" onclick={() => panel?.hidePopover()}>×</button>
	</div>
	{@render children()}
</div>

<style>
	.callout {
		position: fixed;
		inset: auto;
		box-sizing: border-box;
		width: min(22rem, calc(100% - 24px));
		padding: var(--space-4) var(--space-8) var(--space-8);
		margin: 0;
		overflow: visible;
		font: var(--weight-regular) var(--text-md) / 1.45 var(--font-sans);
		color: var(--message-info-fg);
		text-align: left;
		background: var(--message-info-bg);
		border: var(--border-w) solid var(--message-info-fg);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-dialog);
	}

	.callout::before {
		position: absolute;
		width: 12px;
		height: 12px;
		content: '';
		background: inherit;
		border: inherit;
		transform: rotate(45deg);
	}

	.callout--bottom::before {
		top: -7px;
		left: calc(var(--arrow) - 6px);
		border-right: 0;
		border-bottom: 0;
	}

	.callout--top::before {
		bottom: -7px;
		left: calc(var(--arrow) - 6px);
		border-top: 0;
		border-left: 0;
	}

	.callout--right::before {
		top: calc(var(--arrow) - 6px);
		left: -7px;
		border-top: 0;
		border-right: 0;
	}

	.callout__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: var(--text-base);
	}

	.callout__head button {
		min-width: 48px;
		min-height: 48px;
		margin-right: -16px;
		font-size: var(--text-3xl);
		color: inherit;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>
