<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade, fly } from 'svelte/transition';
	import type { MenuEntry } from '$lib/navigation';
	import AccordionMenu from './AccordionMenu.svelte';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import LogoutButton from './LogoutButton.svelte';

	// Phone navigation: the sidebar's look in a drawer sliding from the right over a scrim, under the
	// bottom bar, whose «Cerrar» is its only close control besides the scrim and Esc. The session
	// sits at the top, away from the thumb; the menu at the bottom, by it.
	interface Props {
		open: boolean;
		menu: MenuEntry[];
		/** The open page's href; none on a section outside the menu. */
		currentHref?: string;
		username: string;
	}

	let { open = $bindable(), menu, currentHref, username }: Props = $props();

	const duration = $derived(prefersReducedMotion.current ? 0 : 220);
	// eslint-disable-next-line id-length -- `x` is fly's own option
	const slideIn = $derived({ x: '100%', duration, opacity: 1 });

	// Esc inside a dialog (the logout confirmation) is the dialog's own, not the drawer's.
	function closeOnEscape(event: KeyboardEvent) {
		const isInDialog = event.target instanceof Element && null !== event.target.closest('dialog');
		if (open && 'Escape' === event.key && !isInDialog) {
			open = false;
		}
	}
</script>

<svelte:window onkeydown={closeOnEscape} />

{#if open}
	<div
		class="drawer__scrim"
		aria-hidden="true"
		onclick={() => (open = false)}
		transition:fade={{ duration }}
	></div>
	<div class="drawer" role="dialog" aria-label="Menú" transition:fly={slideIn}>
		<div class="drawer__head">
			<img class="drawer__logo" src="/banquetes-consuelo-c-logo.svg" alt="Banquetes Consuelo C" />
		</div>
		<div class="drawer__session">
			<!-- Offline the shell draws with no session to name. -->
			{#if username}<p class="drawer__username">Sesión: <b>{username}</b></p>{/if}
			<LogoutButton>
				{#snippet trigger(openLogout)}
					<Button type="button" variant="secondary" size="sm" inline onclick={openLogout}>
						<Icon name="exit" />Cerrar sesión
					</Button>
				{/snippet}
			</LogoutButton>
		</div>
		<div class="drawer__menu"><AccordionMenu {menu} {currentHref} /></div>
	</div>
{/if}

<style>
	.drawer__scrim {
		position: fixed;
		inset: 0;
		z-index: 24;
		background: var(--scrim);
	}

	/* Under the bottom bar (z 30), which stays on top: the bottom padding clears it. */
	.drawer {
		position: fixed;
		inset: 0 0 0 auto;
		z-index: 25;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: min(85vw, 340px);
		padding: var(--space-8) var(--space-5) 96px;
		overflow-y: auto;
		color: var(--text-on-dark);
		background: var(--surface-sidebar);
	}

	.drawer__head {
		padding: 0 var(--space-4) var(--space-6);
	}

	/* The logo file draws in currentColor, which an <img> renders black: the drawer needs it white. */
	.drawer__logo {
		display: block;
		width: 90px;
		height: auto;
		filter: brightness(0) invert(1);
	}

	.drawer__session {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
		padding: var(--space-6);
		border-bottom: var(--border-w-hair) solid var(--border-sidebar);
	}

	.drawer__username {
		margin: 0;
		font: var(--weight-semibold) var(--text-label) / 1.2 var(--font-sans);
		color: var(--neutral-400);
	}

	/* The empty space between the session and the menu pushes the menu to the bottom. */
	.drawer__menu {
		padding-top: var(--space-6);
		margin-top: auto;
	}
</style>
