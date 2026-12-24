<!-- PROTOTYPE, throwaway (#1230). Never merge to main. -->
<!-- eslint-disable -- throwaway prototype (#1230) -->
<script lang="ts">
	import { AYUDA_HREF, type ProtoGroup } from '#lib/prototype-nav.ts';
	import Icon from './Icon.svelte';
	import LogoutButton from './LogoutButton.svelte';

	interface Props {
		tree: ProtoGroup[];
		currentHref?: string;
		username: string;
		variant: string;
	}

	let { tree, currentHref, username, variant }: Props = $props();

	let openSet = $state<string[]>(
		'undefined' !== typeof localStorage
			? JSON.parse(localStorage.getItem('proto-1230-open') ?? '[]')
			: []
	);

	function holdsCurrent(group: ProtoGroup) {
		return group.children.some(({ href }) => href === currentHref);
	}

	function isOpen(group: ProtoGroup) {
		return holdsCurrent(group) || openSet.includes(group.label);
	}

	function toggle(group: ProtoGroup) {
		if (holdsCurrent(group)) {
			return;
		}
		openSet = openSet.includes(group.label)
			? openSet.filter((label) => label !== group.label)
			: [...openSet, group.label];
		localStorage.setItem('proto-1230-open', JSON.stringify(openSet));
	}
</script>

<div class="tree tree--{variant}">
	<div class="tree__groups">
		{#each tree as group (group.label)}
			{@const open = isOpen(group)}
			<button
				class="tree__group"
				type="button"
				aria-expanded={open}
				aria-disabled={holdsCurrent(group) || undefined}
				onclick={() => toggle(group)}
			>
				{#if 'B' !== variant}<Icon name={group.icon} />{/if}
				<span>{group.label}</span>
				<span class={['tree__caret', open && 'tree__caret--open']} aria-hidden="true">›</span>
			</button>
			{#if open}
				<div class="tree__pages">
					{#each group.children as child (child.href)}
						{#if child.heading}
							<div class="tree__heading">{child.heading}</div>
						{/if}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- built with resolve() -->
						<a
							class="tree__page"
							href={child.href}
							aria-current={child.href === currentHref ? 'page' : undefined}
						>
							{child.label}
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</div>
			{/if}
		{/each}
	</div>

	<div class="tree__foot">
		{#if 'B' === variant}
			<div class="foot__session">Sesión: <b>{username}</b></div>
			<div class="foot__row">
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
				<a class="foot__button" href={AYUDA_HREF}><Icon name="help" />Ayuda</a>
				<LogoutButton>
					{#snippet trigger(open)}
						<button class="foot__button" type="button" onclick={open}>
							<Icon name="exit" />Cerrar sesión
						</button>
					{/snippet}
				</LogoutButton>
			</div>
		{:else}
			<div class="foot__row">
				{#if 'C' === variant}
					<span class="foot__avatar" aria-hidden="true">{username.slice(0, 1).toUpperCase()}</span>
				{/if}
				<span class="foot__name" title={username}>{username}</span>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
				<a class="foot__icon" href={AYUDA_HREF} aria-label="Ayuda" title="Ayuda">
					<Icon name="help" />
				</a>
				<LogoutButton>
					{#snippet trigger(open)}
						{#if 'C' === variant}
							<button
								class="foot__icon"
								type="button"
								onclick={open}
								aria-label="Cerrar sesión"
								title="Cerrar sesión"
							>
								<Icon name="exit" />
							</button>
						{:else}
							<button class="foot__button" type="button" onclick={open}>
								<Icon name="exit" />Cerrar sesión
							</button>
						{/if}
					{/snippet}
				</LogoutButton>
			</div>
		{/if}
	</div>
</div>

<style>
	/* stylelint-disable */
	.tree {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
		color: var(--text-on-dark);
	}

	.tree__groups {
		flex: 1;
		overflow-y: auto;
		padding: var(--space-6) var(--space-5);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.tree__group,
	.tree__page {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: center;
		width: 100%;
		min-height: 44px;
		padding: 0 var(--space-6);
		font: var(--weight-semibold) 15px / 1.2 var(--font-sans);
		color: var(--text-on-dark);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
	}

	.tree__group:hover,
	.tree__page:hover {
		color: var(--brand-white);
		background: rgb(255 255 255 / 6%);
	}

	.tree__group[aria-disabled] {
		cursor: default;
	}

	.tree__page {
		padding-left: calc(2 * var(--space-6) + var(--icon-size));
		font-weight: var(--weight-regular);
	}

	.tree__page[aria-current='page'],
	.tree__page[aria-current='page']:hover {
		font-weight: var(--weight-semibold);
		color: var(--sand-hover);
		background: var(--sand-tint);
	}

	.tree__heading {
		padding: var(--space-6) var(--space-6) var(--space-2)
			calc(2 * var(--space-6) + var(--icon-size));
		font: var(--weight-semibold) 12px / 1.2 var(--font-sans);
		color: var(--neutral-400);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.tree__caret {
		margin-left: auto;
		font-size: 22px;
		font-weight: var(--weight-regular);
		line-height: 0;
		color: var(--neutral-400);
		transition: transform 0.2s ease;
	}

	.tree__caret--open {
		transform: rotate(90deg);
	}

	/* B: section headings, no icons, no indent */
	.tree--B .tree__group {
		min-height: 36px;
		margin-top: var(--space-6);
		font: var(--weight-semibold) 12px / 1.2 var(--font-sans);
		color: var(--neutral-400);
		text-transform: uppercase;
		letter-spacing: 0.08em;
	}

	.tree--B .tree__group:first-child {
		margin-top: 0;
	}

	.tree--B .tree__page {
		padding-left: var(--space-6);
	}

	.tree--B .tree__heading {
		padding-left: var(--space-6);
	}

	/* C: rail line under the open group */
	.tree--C .tree__pages {
		margin-left: calc(var(--space-6) + var(--icon-size) / 2);
		padding-left: var(--space-4);
		border-left: 2px solid var(--border-sidebar);
	}

	.tree--C .tree__page,
	.tree--C .tree__heading {
		padding-left: var(--space-6);
	}

	.tree--C .tree__page[aria-current='page'] {
		position: relative;
	}

	.tree--C .tree__page[aria-current='page']::before {
		position: absolute;
		top: 8px;
		bottom: 8px;
		left: calc(-1 * var(--space-4) - 2px);
		width: 2px;
		content: '';
		background: var(--sand-tint);
	}

	.tree__foot {
		flex: none;
		padding: var(--space-5);
		border-top: var(--border-w-hair) solid var(--border-sidebar);
	}

	.foot__row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
	}

	.foot__session {
		padding: var(--space-3) var(--space-4) var(--space-4);
		font: var(--weight-regular) 13px / 1.2 var(--font-sans);
		color: var(--neutral-400);
	}

	.foot__session b {
		color: var(--text-on-dark);
	}

	.foot__name {
		flex: 1;
		min-width: 4em;
		padding-left: var(--space-3);
		overflow: hidden;
		font: var(--weight-semibold) 14px / 1.2 var(--font-sans);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.foot__avatar {
		display: grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		font: var(--weight-bold) 14px / 1 var(--font-sans);
		color: var(--sand-hover);
		background: var(--sand-tint);
		border-radius: 50%;
	}

	.foot__icon,
	.foot__button {
		display: inline-flex;
		flex: none;
		gap: var(--space-3);
		align-items: center;
		justify-content: center;
		min-width: 44px;
		height: 44px;
		padding: 0 var(--space-4);
		font: var(--weight-semibold) 14px / 1 var(--font-sans);
		color: var(--brand-white);
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
	}

	.foot__icon {
		padding: 0;
		color: var(--neutral-300);
	}

	.foot__icon:hover,
	.foot__button:hover {
		color: var(--brand-white);
		background: rgb(255 255 255 / 8%);
	}

	.tree--B .foot__button {
		flex: 1;
		border: 1px solid var(--border-sidebar);
	}
</style>
