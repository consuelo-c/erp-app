<!-- PROTOTYPE, throwaway (#1230). Never merge to main. -->
<!-- eslint-disable -- throwaway prototype (#1230) -->
<script lang="ts" module>
	import type { MenuAction } from './ActionMenu.svelte';

	export type PrototypeActionGroup = {
		label: string;
		actions: (MenuAction | false)[];
		isDanger?: boolean;
	};
</script>

<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import Icon from './Icon.svelte';

	let { groups, variant }: { groups: PrototypeActionGroup[]; variant: string } = $props();

	const shown = $derived(
		groups
			.map((group) => ({
				...group,
				actions: group.actions.filter((action): action is MenuAction => false !== action)
			}))
			.filter((group) => group.actions.length)
	);

	const isDesktop = new MediaQuery('min-width: 1024px', false);
	let isOpen = $state(false);
	let root = $state<HTMLElement>();
	let toggle = $state<HTMLButtonElement>();
	const listId = $props.id();

	function close() {
		isOpen = false;
		toggle?.focus();
	}

	function closeOutside(event: PointerEvent) {
		if (isOpen && isDesktop.current && !root?.contains(event.target as Node)) {
			isOpen = false;
		}
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (isOpen && 'Escape' === event.key) {
			close();
		}
	}

	function choose(action: MenuAction) {
		if (action.disabled) {
			return;
		}
		isOpen = false;
		action.onclick?.();
	}
</script>

<svelte:window onpointerdown={closeOutside} onkeydown={closeOnEscape} />

{#snippet rows()}
	{#each shown as group, index (group.label)}
		<div
			class={['menu__group', group.isDanger && 'menu__group--danger', index && 'menu__group--next']}
		>
			{#if 'B' !== variant}
				<div class="menu__label">{group.label}</div>
			{/if}
			{#each group.actions as action (action.label)}
				{#if action.href && !action.disabled}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
					<a class="menu__row" href={action.href} onclick={() => choose(action)}>
						<span class="menu__icon"><Icon name={action.icon} /></span>{action.label}
					</a>
				{:else}
					<button
						type="button"
						class="menu__row"
						disabled={action.disabled}
						onclick={() => choose(action)}
					>
						<span class="menu__icon"><Icon name={action.icon} /></span>
						<span class="menu__text">
							{action.label}
							{#if action.disabled && action.reason}<small>{action.reason}</small>{/if}
						</span>
					</button>
				{/if}
			{/each}
		</div>
	{/each}
{/snippet}

{#if shown.length}
	<div class="menu menu--{variant}" bind:this={root}>
		<button
			bind:this={toggle}
			type="button"
			class="menu__toggle"
			aria-label="Más acciones"
			title="Más acciones"
			aria-haspopup="true"
			aria-expanded={isOpen}
			aria-controls={listId}
			onclick={() => (isOpen = !isOpen)}
		>
			<Icon name="more" />
		</button>
		{#if isOpen && isDesktop.current}
			<div class="menu__list" id={listId}>{@render rows()}</div>
		{:else if isOpen}
			<div class="sheet__scrim" aria-hidden="true" onclick={close}></div>
			<div
				class="sheet menu--{variant}"
				id={listId}
				role="dialog"
				aria-modal="true"
				aria-label="Más acciones"
			>
				<div class="sheet__grip" aria-hidden="true"></div>
				<div class="sheet__body">{@render rows()}</div>
				<button type="button" class="sheet__cancel" onclick={close}>Cancelar</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	/* stylelint-disable */
	.menu {
		position: relative;
		flex: none;
	}

	.menu__toggle {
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

	.menu__list {
		position: absolute;
		top: calc(100% + var(--space-2));
		right: 0;
		z-index: 20;
		min-width: 260px;
		padding: var(--space-2);
		background: var(--surface-card);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-dialog);
	}

	.menu__group--next {
		margin-top: var(--space-2);
		padding-top: var(--space-2);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.menu--A .menu__group--next:not(.menu__group--danger) {
		border-top: 0;
		padding-top: 0;
	}

	.menu__label {
		padding: var(--space-4) var(--space-6) var(--space-2);
		font: var(--weight-semibold) 12px / 1.2 var(--font-sans);
		color: var(--text-secondary);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.menu__row {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-5);
		align-items: center;
		width: 100%;
		min-height: var(--tap-min);
		padding: var(--space-3) var(--space-6);
		font: var(--type-body);
		color: var(--text-body);
		text-align: left;
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-input);
	}

	.menu__row:hover:not(:disabled) {
		background: var(--surface-subtle);
	}

	.menu__row:disabled {
		color: var(--text-disabled);
	}

	.menu__text {
		display: flex;
		flex-direction: column;
	}

	.menu__text small {
		font-size: 13px;
		white-space: normal;
	}

	.menu__icon {
		display: grid;
		place-items: center;
	}

	.menu__group--danger .menu__row,
	.menu__group--danger .menu__label {
		color: var(--error-fg);
	}

	.menu__group--danger .menu__row:hover {
		background: var(--error-bg);
	}

	/* C: section labels in body color, icons in tinted squares, danger in a tinted block */
	.menu--C .menu__label {
		font-size: 13px;
		color: var(--text-body);
		text-transform: none;
		letter-spacing: 0;
	}

	.menu--C .menu__group--next {
		border-top: 0;
	}

	.menu--C .menu__icon {
		width: 32px;
		height: 32px;
		background: var(--surface-subtle);
		border-radius: 8px;
	}

	.menu--C .menu__group--danger {
		margin-top: var(--space-4);
		padding: var(--space-2);
		background: color-mix(in srgb, var(--error-bg) 50%, transparent);
		border-radius: var(--radius-card);
	}

	.menu--C .menu__group--danger .menu__icon {
		background: var(--error-bg);
	}

	.sheet__scrim {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: var(--scrim);
	}

	.sheet {
		position: fixed;
		inset: auto 0 0;
		z-index: 51;
		display: flex;
		flex-direction: column;
		max-height: 70dvh;
		background: var(--surface-card);
		border-radius: 20px 20px 0 0;
		padding-bottom: var(--space-10);
	}

	.sheet__grip {
		flex: none;
		width: 40px;
		height: 4px;
		margin: var(--space-5) auto var(--space-3);
		background: var(--neutral-300);
		border-radius: 2px;
	}

	.sheet__body {
		flex: 1;
		min-height: 0;
		padding: 0 var(--space-5);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.sheet .menu__row {
		min-height: 48px;
	}

	.sheet__cancel {
		flex: none;
		min-height: 48px;
		margin: var(--space-4) var(--space-5) 0;
		font: var(--weight-semibold) 16px / 1 var(--font-sans);
		color: var(--brand-ink);
		background: none;
		border: 0;
		border-top: var(--border-w-hair) solid var(--border-default);
	}
</style>
