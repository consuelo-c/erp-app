<script lang="ts">
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { slide } from 'svelte/transition';
	import { findCurrentParent, startsSubheading, type MenuEntry } from '#lib/navigation.ts';
	import { loadOpenGroups, saveOpenGroups } from '#lib/offline.ts';
	import Icon from './Icon.svelte';

	interface Props {
		menu: MenuEntry[];
		currentHref?: string;
		isCompact?: boolean;
	}

	let { menu, currentHref, isCompact = false }: Props = $props();

	const currentLabel = $derived(findCurrentParent(menu, currentHref)?.label);
	let rememberedOpen = $state<string[]>([]);

	const openLabels = $derived(
		undefined === currentLabel ? rememberedOpen : [...new Set([...rememberedOpen, currentLabel])]
	);

	function rememberOpen(labels: string[]) {
		rememberedOpen = labels;
		saveOpenGroups(labels);
	}

	onMount(() => {
		rememberedOpen = loadOpenGroups();
	});

	$effect(() => {
		if (undefined !== currentLabel && !rememberedOpen.includes(currentLabel)) {
			rememberOpen([...rememberedOpen, currentLabel]);
		}
	});

	function toggleGroup(label: string) {
		if (label === currentLabel) {
			return;
		}
		rememberOpen(
			rememberedOpen.includes(label)
				? rememberedOpen.filter((open) => open !== label)
				: [...rememberedOpen, label]
		);
	}

	function ariaCurrent(href: string) {
		return href === currentHref ? 'page' : undefined;
	}
</script>

<div class={['accordion', isCompact && 'accordion--compact']}>
	{#each menu as parent (parent.label)}
		{@const isOpen = openLabels.includes(parent.label)}
		{@const holdsCurrent = parent.label === currentLabel}
		<button
			class="accordion__item"
			type="button"
			aria-expanded={isOpen}
			aria-disabled={holdsCurrent || undefined}
			onclick={() => toggleGroup(parent.label)}
		>
			<Icon name={parent.icon} />{parent.label}
			<span class={['accordion__caret', isOpen && 'accordion__caret--open']} aria-hidden="true">
				›
			</span>
		</button>
		{#if isOpen}
			<div
				class="accordion__pages"
				transition:slide={{ duration: prefersReducedMotion.current ? 0 : 200 }}
			>
				{#each parent.children as page, index (page.href)}
					{#if startsSubheading(page, parent.children[index - 1])}
						<p class="accordion__subheading">{page.subheading}</p>
					{/if}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- MENU builds its hrefs with resolve() -->
					<a
						class="accordion__item accordion__item--child"
						href={page.href}
						aria-current={ariaCurrent(page.href)}
					>
						{page.label}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/each}
			</div>
		{/if}
	{/each}
</div>

<style>
	.accordion,
	.accordion__pages {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.accordion__item {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: center;
		width: 100%;
		min-height: 48px;
		padding: 0 var(--space-6);
		font: var(--weight-semibold) var(--text-md) / 1.2 var(--font-sans);
		color: var(--text-on-dark);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
	}

	.accordion--compact .accordion__item {
		min-height: 44px;
		font-size: var(--text-base);
	}

	.accordion__item:hover {
		color: var(--text-on-dark-strong);
		background: var(--sidebar-hover);
	}

	.accordion__item[aria-disabled='true'] {
		cursor: default;
	}

	.accordion__pages {
		padding-left: var(--space-4);
		margin-left: calc(var(--space-6) + var(--icon-size) / 2);
		border-left: 2px solid var(--border-sidebar);
	}

	.accordion__item--child {
		position: relative;
		font-weight: var(--weight-regular);
	}

	.accordion__item--child[aria-current='page'],
	.accordion__item--child[aria-current='page']:hover {
		font-weight: var(--weight-semibold);
		color: var(--nav-active-fg);
		background: var(--nav-active-bg);
	}

	.accordion__item--child[aria-current='page']::before {
		position: absolute;
		top: var(--space-4);
		bottom: var(--space-4);
		left: calc(-1 * var(--space-4) - 2px);
		width: 2px;
		content: '';
		background: var(--nav-active-rule);
	}

	.accordion__subheading {
		padding: var(--space-6) var(--space-6) var(--space-2);
		margin: 0;
		font: var(--weight-semibold) var(--text-label) / 1.2 var(--font-sans);
		color: var(--text-on-dark-muted);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.accordion__caret {
		margin-left: auto;
		font-size: 22px;
		font-weight: var(--weight-regular);
		line-height: 0;
		color: var(--text-on-dark-muted);
		transition: transform 0.2s ease;
	}

	.accordion__caret--open {
		transform: rotate(90deg);
	}

	@media (prefers-reduced-motion: reduce) {
		.accordion__caret {
			transition: none;
		}
	}
</style>
