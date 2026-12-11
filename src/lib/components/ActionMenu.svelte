<script lang="ts" module>
	import type { ComponentProps } from 'svelte';
	import type Icon from './Icon.svelte';

	export interface MenuAction {
		label: string;
		icon: ComponentProps<typeof Icon>['name'];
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

	let isOpen = $state(false);
	let root = $state<HTMLElement>();
	const listId = $props.id();

	function closeOutside(event: PointerEvent) {
		if (isOpen && !root?.contains(event.target as Node)) {
			isOpen = false;
		}
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (isOpen && 'Escape' === event.key) {
			isOpen = false;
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

{#if shown.length}
	<div class="action-menu" bind:this={root}>
		<button
			type="button"
			class="action-menu__toggle"
			aria-label="Más acciones"
			title="Más acciones"
			aria-expanded={isOpen}
			aria-controls={listId}
			onclick={() => (isOpen = !isOpen)}
		>
			<IconComponent name="more" />
		</button>
		<ul class="action-menu__list" id={listId} hidden={!isOpen}>
			{#each shown as action (action.label)}
				<li>
					{#if action.href && !action.disabled}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
						<a
							class="action-menu__row"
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
							class="action-menu__row"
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
		list-style: none;
		background: var(--surface-card);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-dialog);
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
