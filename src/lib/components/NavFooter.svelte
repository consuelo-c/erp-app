<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from './Icon.svelte';
	import LogoutButton from './LogoutButton.svelte';

	interface Props {
		username: string;
		pathname?: string;
	}

	let { username, pathname }: Props = $props();

	const ayudaHref = resolve('/(app)/ayuda');
</script>

<div class="nav-footer">
	<span class="nav-footer__avatar" aria-hidden="true">{username.slice(0, 1).toUpperCase()}</span>
	<span class="nav-footer__name" title={username}>{username}</span>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
	<a
		class="nav-footer__icon"
		href={ayudaHref}
		aria-label="Ayuda"
		title="Ayuda"
		aria-current={pathname === ayudaHref ? 'page' : undefined}
	>
		<Icon name="help" />
	</a>
	<LogoutButton>
		{#snippet trigger(open)}
			<button
				class="nav-footer__icon"
				type="button"
				aria-label="Cerrar sesión"
				title="Cerrar sesión"
				onclick={open}
			>
				<Icon name="exit" />
			</button>
		{/snippet}
	</LogoutButton>
</div>

<style>
	.nav-footer {
		display: flex;
		flex: none;
		gap: var(--space-3);
		align-items: center;
		padding: var(--space-5);
		border-top: var(--border-w-hair) solid var(--border-sidebar);
	}

	.nav-footer__avatar {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--avatar-size);
		height: var(--avatar-size);
		font: var(--weight-bold) var(--text-md) / 1 var(--font-sans);
		color: var(--nav-active-fg);
		background: var(--nav-active-bg);
		border-radius: 50%;
	}

	.nav-footer__name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		font: var(--weight-semibold) var(--text-md) / 1.2 var(--font-sans);
		color: var(--text-on-dark);
		white-space: nowrap;
	}

	.nav-footer__icon {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--tap-min);
		height: var(--tap-min);
		padding: 0;
		color: var(--text-on-dark-strong);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
	}

	.nav-footer__icon:hover,
	.nav-footer__icon[aria-current='page'] {
		background: var(--sidebar-pressed);
	}
</style>
