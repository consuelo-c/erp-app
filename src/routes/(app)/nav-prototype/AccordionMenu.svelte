<script lang="ts">
	// PROTOTYPE for #864, throwaway: the accordion both the sidebar and the phone menu use.
	// A parent with children only opens and closes; Despachos and Ayuda stay links.
	import { untrack } from 'svelte';
	import { slide } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import type { MenuEntry } from '$lib/navigation';
	import type { NavVariant } from './variants';

	interface Props {
		menu: MenuEntry[];
		currentHref?: string;
		variant: NavVariant;
		theme: 'dark' | 'light';
		/** In the phone's drawer: pushed to the bottom, by the thumb. */
		isBottomAligned?: boolean;
	}

	let { menu, currentHref, variant, theme, isBottomAligned = false }: Props = $props();

	const STORAGE_KEY = 'nav-prototype-open';

	function pagesOf(parent: MenuEntry) {
		const own = parent.ownHref ? [{ label: variant.ownLabel(parent), href: parent.ownHref }] : [];
		return [...own, ...parent.children];
	}

	function holdsCurrent(parent: MenuEntry) {
		return pagesOf(parent).some(({ href }) => href === currentHref);
	}

	function readRemembered(): string[] {
		if (!variant.isRemembered || 'undefined' === typeof localStorage) {
			return [];
		}
		return JSON.parse(localStorage.getItem(`${STORAGE_KEY}-${variant.key}`) ?? '[]');
	}

	function initial(): string[] {
		const current = menu.find((parent) => parent.children.length && holdsCurrent(parent))?.label;
		const remembered = readRemembered();
		if (!variant.isMulti) {
			return current ? [current] : remembered.slice(0, 1);
		}
		return [...new Set([...remembered, ...(current ? [current] : [])])];
	}

	let openLabels = $state<string[]>(initial());

	// Landing on a page (from the bar, a link) opens its section; only a page change reruns it, so
	// opening another section by hand isn't undone.
	$effect(() => {
		const current = menu.find((parent) => parent.children.length && holdsCurrent(parent))?.label;
		untrack(() => {
			if (current && !openLabels.includes(current)) {
				openLabels = variant.isMulti ? [...openLabels, current] : [current];
			}
		});
	});

	function toggle(label: string) {
		const isOpen = openLabels.includes(label);
		if (variant.isMulti) {
			openLabels = isOpen ? openLabels.filter((open) => open !== label) : [...openLabels, label];
		} else {
			openLabels = isOpen ? [] : [label];
		}
		if (variant.isRemembered) {
			localStorage.setItem(`${STORAGE_KEY}-${variant.key}`, JSON.stringify(openLabels));
		}
	}

	function ariaCurrent(href: string | undefined) {
		return undefined !== currentHref && href === currentHref ? 'page' : undefined;
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- PROTOTYPE -->
<div class={['accordion', `accordion--${theme}`, isBottomAligned && 'accordion--bottom']}>
	{#each menu as parent (parent.label)}
		{@const pages = pagesOf(parent)}
		{#if 0 === parent.children.length}
			<a class="accordion__item" href={parent.href} aria-current={ariaCurrent(parent.ownHref)}>
				<Icon name={parent.icon} />{parent.label}
			</a>
		{:else}
			{@const isOpen = openLabels.includes(parent.label)}
			<button
				class={['accordion__item', holdsCurrent(parent) && !isOpen && 'accordion__item--holds']}
				type="button"
				aria-expanded={isOpen}
				onclick={() => toggle(parent.label)}
			>
				<Icon name={parent.icon} />{parent.label}
				<span class={['accordion__caret', isOpen && 'accordion__caret--open']} aria-hidden="true"
					>›</span
				>
			</button>
			{#if isOpen}
				<div
					class="accordion__children"
					transition:slide={{ duration: variant.isAnimated ? 200 : 0 }}
				>
					{#each pages as page (page.href)}
						<a
							class="accordion__item accordion__item--child"
							href={page.href}
							aria-current={ariaCurrent(page.href)}>{page.label}</a
						>
					{/each}
				</div>
			{/if}
		{/if}
	{/each}
</div>

<style>
	.accordion {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.accordion--bottom {
		margin-top: auto;
	}

	.accordion__children {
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
		min-height: var(--tap-min);
		padding: var(--space-6);
		font: var(--weight-semibold) var(--text-md) / 1.2 var(--font-sans);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
	}

	.accordion--dark .accordion__item {
		color: var(--text-on-dark);
	}

	.accordion--light .accordion__item {
		color: var(--text-body);
	}

	.accordion__item--child {
		padding-left: calc(2 * var(--space-6) + var(--icon-size));
		font-weight: var(--weight-regular);
	}

	.accordion__item[aria-current='page'] {
		font-weight: var(--weight-bold);
		color: var(--neutral-900);
		background: var(--brand-yellow);
	}

	/* A closed section holding the current page. */
	.accordion--dark .accordion__item--holds {
		background: var(--neutral-800);
	}

	.accordion--light .accordion__item--holds {
		background: var(--neutral-100);
	}

	.accordion__caret {
		margin-left: auto;
		font-size: 22px;
		font-weight: var(--weight-regular);
		line-height: 0;
		color: var(--neutral-400);
		transition: transform 0.15s ease;
	}

	.accordion__caret--open {
		transform: rotate(90deg);
	}
</style>
