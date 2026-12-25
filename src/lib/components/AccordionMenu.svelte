<script lang="ts">
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { slide } from 'svelte/transition';
	import { findCurrentParent, type MenuEntry } from '#lib/navigation.ts';
	import Icon from './Icon.svelte';

	interface Props {
		menu: MenuEntry[];
		currentHref?: string;
		compact?: boolean;
	}

	const STORAGE_KEY = 'menu-open-groups';

	let { menu, currentHref, compact = false }: Props = $props();

	const currentLabel = $derived(findCurrentParent(menu, currentHref)?.label);
	let storedOpen = $state<string[]>([]);

	const openLabels = $derived(
		undefined === currentLabel ? storedOpen : [...new Set([...storedOpen, currentLabel])]
	);

	function readStored(): string[] {
		try {
			const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
			return Array.isArray(parsed)
				? parsed.filter((label): label is string => 'string' === typeof label)
				: [];
		} catch {
			return [];
		}
	}

	function save(labels: string[]) {
		storedOpen = labels;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(labels));
		} catch {
			return;
		}
	}

	$effect(() => {
		const label = currentLabel;
		untrack(() => {
			save([...new Set([...readStored(), ...storedOpen, ...(undefined === label ? [] : [label])])]);
		});
	});

	function toggle(label: string) {
		if (label === currentLabel) {
			return;
		}
		save(
			storedOpen.includes(label)
				? storedOpen.filter((open) => open !== label)
				: [...storedOpen, label]
		);
	}

	function ariaCurrent(href: string) {
		return href === currentHref ? 'page' : undefined;
	}
</script>

<div class={['accordion', compact && 'accordion--compact']}>
	{#each menu as parent (parent.label)}
		{@const isOpen = openLabels.includes(parent.label)}
		{@const holdsCurrent = parent.label === currentLabel}
		<button
			class="accordion__item"
			type="button"
			aria-expanded={isOpen}
			aria-disabled={holdsCurrent || undefined}
			onclick={() => toggle(parent.label)}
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
					{#if undefined !== page.subheading && page.subheading !== parent.children[index - 1]?.subheading}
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
		font-size: 15px;
	}

	.accordion__item:hover {
		color: var(--brand-white);
		background: rgb(255 255 255 / 6%);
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
		color: var(--sand-hover);
		background: var(--sand-tint);
	}

	.accordion__item--child[aria-current='page']::before {
		position: absolute;
		top: 8px;
		bottom: 8px;
		left: calc(-1 * var(--space-4) - 2px);
		width: 2px;
		content: '';
		background: var(--sand);
	}

	.accordion__subheading {
		padding: var(--space-6) var(--space-6) var(--space-2);
		margin: 0;
		font: var(--weight-semibold) 12px / 1.2 var(--font-sans);
		color: var(--neutral-400);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.accordion__caret {
		margin-left: auto;
		font-size: 22px;
		font-weight: var(--weight-regular);
		line-height: 0;
		color: var(--neutral-400);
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
