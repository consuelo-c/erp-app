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
	import { getContext, tick } from 'svelte';
	import { BOTTOM_BAR_TOP } from '#lib/bottom-bar.ts';
	import IconComponent from './Icon.svelte';

	interface Props {
		actions: (MenuAction | false)[];
		hint?: string;
	}

	let { actions, hint }: Props = $props();

	const shown = $derived(actions.filter((action) => false !== action));
	const groups = $derived(
		MENU_GROUPS.map((group) => shown.filter((action) => group === action.group)).filter(
			(groupActions) => groupActions.length
		)
	);

	let isOpen = $state(false);
	let maxHeight = $state<number>();
	let root = $state<HTMLElement>();
	let list = $state<HTMLElement>();
	let toggleButton = $state<HTMLButtonElement>();
	const listId = $props.id();
	const bottomBarTop = getContext<(() => number | undefined) | undefined>(BOTTOM_BAR_TOP);
	const BAR_CLEARANCE = 8;

	function closeOutside(event: PointerEvent) {
		if (isOpen && !root?.contains(event.target as Node)) {
			isOpen = false;
			if (root?.contains(document.activeElement)) {
				toggleButton?.focus();
			}
		}
	}

	async function toggleMenu() {
		isOpen = !isOpen;
		if (isOpen) {
			await tick();
			const floor = bottomBarTop?.() ?? window.innerHeight;
			maxHeight = Math.max(0, floor - (list?.getBoundingClientRect().top ?? floor) - BAR_CLEARANCE);
		}
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (isOpen && 'Escape' === event.key) {
			isOpen = false;
			toggleButton?.focus();
		}
	}

	function choose(action: MenuAction) {
		if (action.disabled) {
			return;
		}
		isOpen = false;
		toggleButton?.focus();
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
			bind:this={toggleButton}
			onclick={toggleMenu}
		>
			<IconComponent name="more" />
		</button>
		<ul
			class="action-menu__list"
			id={listId}
			bind:this={list}
			hidden={!isOpen}
			style:max-height={undefined === maxHeight ? undefined : `${maxHeight}px`}
		>
			{#each groups as groupActions, index (groupActions[0].group)}
				{#if index > 0}
					<li class="action-menu__separator" role="separator"></li>
				{/if}
				{#each groupActions as action (action.label)}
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
										<span class="action-menu__label">{action.label}</span>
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
			{#if hint}<li class="action-menu__hint">{hint}</li>{/if}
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
		box-sizing: border-box;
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
		background: var(--border-default);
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
		color: var(--message-error-fg);
	}

	.action-menu__row:disabled {
		color: var(--disabled-fg);
		text-decoration: line-through;
		cursor: not-allowed;
		background: var(--disabled-bg);
		border: var(--border-w-hair) dashed var(--disabled-border);
	}

	.action-menu__row:disabled .action-menu__label {
		text-decoration: line-through;
	}

	.action-menu__text {
		display: inline-flex;
		flex-direction: column;
	}

	.action-menu__reason {
		max-width: 260px;
		font-size: var(--text-sm);
		color: var(--text-secondary);
		white-space: normal;
	}

	.action-menu__hint {
		max-width: 260px;
		padding: var(--space-4) var(--space-6);
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	.action-menu__row:hover:not(:disabled) {
		background: var(--surface-subtle);
	}
</style>
