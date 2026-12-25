<script lang="ts" module>
	import type { ComponentProps } from 'svelte';
	import type Icon from './Icon.svelte';

	export const MENU_GROUPS = ['view', 'edit', 'money', 'notes', 'danger'] as const;
	export type MenuGroup = (typeof MENU_GROUPS)[number];

	export interface MenuAction {
		label: string;
		icon: ComponentProps<typeof Icon>['name'];
		group: MenuGroup;
		href?: string;
		reload?: boolean;
		onclick?: () => void;
		disabled?: boolean;
		reason?: string;
	}
</script>

<script lang="ts">
	import IconComponent from './Icon.svelte';

	interface Props {
		actions: (MenuAction | false)[];
	}

	let { actions }: Props = $props();

	const shown = $derived(actions.filter((action) => false !== action));
	const sections = $derived(
		MENU_GROUPS.map((group) => shown.filter((action) => group === action.group)).filter(
			(rows) => rows.length
		)
	);

	let isOpen = $state(false);
	let maxHeight = $state<number>();
	let root = $state<HTMLElement>();
	let toggle = $state<HTMLButtonElement>();
	const listId = $props.id();
	const GAP = 8;

	function closeOutside(event: PointerEvent) {
		if (isOpen && !root?.contains(event.target as Node)) {
			isOpen = false;
			if (root?.contains(document.activeElement)) {
				toggle?.focus();
			}
		}
	}

	function toggleMenu() {
		isOpen = !isOpen;
		if (isOpen && toggle) {
			const bar = document.querySelector('.bottom-nav')?.getBoundingClientRect();
			const floor = bar && bar.height > 0 ? bar.top : window.innerHeight;
			maxHeight = Math.max(0, floor - toggle.getBoundingClientRect().bottom - GAP);
		}
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (isOpen && 'Escape' === event.key) {
			isOpen = false;
			toggle?.focus();
		}
	}

	function choose(action: MenuAction) {
		if (action.disabled) {
			return;
		}
		isOpen = false;
		toggle?.focus();
		action.onclick?.();
	}
</script>

<svelte:window onpointerdown={closeOutside} onkeydown={closeOnEscape} />

{#if shown.length}
	<div class="action-menu" bind:this={root}>
		<button
			type="button"
			class="action-menu__toggle"
			aria-label="Más acciones"
			title="Más acciones"
			aria-haspopup="true"
			aria-expanded={isOpen}
			aria-controls={listId}
			bind:this={toggle}
			onclick={toggleMenu}
		>
			<IconComponent name="more" />
		</button>
		<ul
			class="action-menu__list"
			id={listId}
			hidden={!isOpen}
			style:max-height={undefined === maxHeight ? undefined : `${maxHeight}px`}
		>
			{#each sections as rows, index (rows[0].group)}
				{#if index > 0}
					<li class="action-menu__separator" role="separator"></li>
				{/if}
				{#each rows as action (action.label)}
					<li>
						{#if action.href && !action.disabled}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
							<a
								class={[
									'action-menu__row',
									'danger' === action.group && 'action-menu__row--danger'
								]}
								href={action.href}
								data-sveltekit-reload={action.reload || undefined}
								onclick={() => choose(action)}
							>
								<IconComponent name={action.icon} />
								{action.label}
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{:else}
							<button
								type="button"
								class={[
									'action-menu__row',
									'danger' === action.group && 'action-menu__row--danger'
								]}
								disabled={action.disabled}
								onclick={() => choose(action)}
							>
								<IconComponent name={action.icon} />
								{#if action.disabled && action.reason}
									<span class="action-menu__text">
										{action.label}
										<small class="action-menu__reason">{action.reason}</small>
									</span>
								{:else}
									{action.label}
								{/if}
							</button>
						{/if}
					</li>
				{/each}
			{/each}
		</ul>
	</div>
{/if}

<style>
	.action-menu {
		position: relative;
		flex: none;
	}

	.action-menu__toggle {
		display: grid;
		place-items: center;
		width: var(--tap-min);
		height: var(--tap-min);
		padding: 0;
		color: var(--text-body);
		cursor: pointer;
		background: var(--surface-subtle);
		border: 0;
		border-radius: var(--radius-round);
	}

	.action-menu__list {
		position: absolute;
		top: calc(100% + var(--space-2));
		right: 0;
		z-index: 20;
		min-width: 240px;
		padding: var(--space-2);
		margin: 0;
		overflow-y: auto;
		list-style: none;
		background: var(--surface-card);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-dialog);
	}

	.action-menu__separator {
		height: 1px;
		margin: var(--space-2) 0;
		background: var(--border-subtle);
	}

	.action-menu__list[hidden] {
		display: none;
	}

	.action-menu__row {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-5);
		align-items: center;
		width: 100%;
		min-height: var(--tap-min);
		padding: var(--space-4) var(--space-6);
		font: inherit;
		color: var(--text-body);
		text-align: left;
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-input);
	}

	.action-menu__row--danger {
		color: var(--text-danger);
	}

	.action-menu__row:disabled {
		color: var(--text-disabled);
		cursor: default;
	}

	.action-menu__text {
		display: flex;
		flex-direction: column;
	}

	.action-menu__reason {
		max-width: 260px;
		font-size: var(--text-sm);
		white-space: normal;
	}

	.action-menu__row:hover:not(:disabled) {
		background: var(--surface-subtle);
	}
</style>
