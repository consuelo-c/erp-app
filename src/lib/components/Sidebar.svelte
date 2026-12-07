<script lang="ts">
	import type { MenuEntry } from '$lib/navigation';
	import AccordionMenu from './AccordionMenu.svelte';
	import Icon from './Icon.svelte';
	import LogoutButton from './LogoutButton.svelte';

	// Desktop navigation: the logo, the login's menu as an accordion, and the session at its foot.
	interface Props {
		menu: MenuEntry[];
		/** The open page's href; none on a section outside the menu. */
		currentHref?: string;
		username: string;
	}

	let { menu, currentHref, username }: Props = $props();
</script>

<nav class="sidebar" aria-label="Principal">
	<div class="sidebar__brand">
		<img class="sidebar__logo" src="/banquetes-consuelo-c-logo.svg" alt="Banquetes Consuelo C" />
	</div>
	<div class="sidebar__nav"><AccordionMenu {menu} {currentHref} /></div>
	<div class="sidebar__nav sidebar__foot">
		<!-- Offline the shell draws with no session to name. -->
		{#if username}<div class="sidebar__session">Sesión: {username}</div>{/if}
		<LogoutButton>
			{#snippet trigger(open)}
				<button class="sidebar__item" type="button" onclick={open}>
					<Icon name="exit" />Cerrar sesión
				</button>
			{/snippet}
		</LogoutButton>
	</div>
</nav>

<style>
	.sidebar {
		box-sizing: border-box;
		display: flex;
		flex: none;
		flex-direction: column;
		width: var(--sidebar-w);

		/* Taller than the window, the menu grows the page rather than scroll inside. */
		min-height: 100%;
		background: var(--surface-sidebar);
	}

	.sidebar__brand {
		display: flex;
		align-items: center;
		padding: var(--space-10) var(--space-9);
		border-bottom: var(--border-w-hair) solid var(--border-sidebar);
	}

	/* The logo file draws in currentColor, which an <img> renders black: the sidebar needs it white. */
	.sidebar__logo {
		display: block;
		width: 100px;
		height: auto;
		filter: brightness(0) invert(1);
	}

	.sidebar__nav {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-7) var(--space-5);
	}

	/* «Cerrar sesión», drawn as the menu's items are. */
	.sidebar__item {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: center;
		width: 100%;
		padding: var(--space-6);
		font: var(--weight-semibold) var(--text-md) / 1.2 var(--font-sans);
		color: var(--text-on-dark);
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
	}

	.sidebar__foot {
		background: var(--surface-sidebar);
		border-top: var(--border-w-hair) solid var(--border-sidebar);
	}

	.sidebar__session {
		padding: var(--space-6) var(--space-6) var(--space-1);
		font: var(--weight-semibold) var(--text-label) / 1.2 var(--font-sans);
		color: var(--neutral-400);
	}
</style>
