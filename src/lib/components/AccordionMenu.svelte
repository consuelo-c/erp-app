<script lang="ts">
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { slide } from 'svelte/transition';
	import {
		findCurrentParent,
		getParentPages,
		isAccordionParent,
		type MenuEntry
	} from '$lib/navigation';
	import Icon from './Icon.svelte';

	// The login's menu tree on a dark surface, the sidebar's and the phone drawer's. A parent with
	// more than one page only opens and closes them beneath it, its own page first; any other parent
	// is a direct link. One section is open at a time, never stored: the current page's opens on
	// load and on each page change.
	interface Props {
		menu: MenuEntry[];
		/** The open page's href; none on a section outside the menu. */
		currentHref?: string;
	}

	let { menu, currentHref }: Props = $props();

	/** The section holding the current page, if it opens and closes. */
	function findCurrentSection(): string | undefined {
		const parent = findCurrentParent(menu, currentHref);
		return parent && isAccordionParent(parent) ? parent.label : undefined;
	}

	let openLabel = $state(findCurrentSection());

	// Only a page change reruns this, so a section opened by hand stays open until then.
	$effect(() => {
		void currentHref;
		untrack(() => {
			openLabel = findCurrentSection() ?? openLabel;
		});
	});

	function toggle(label: string) {
		openLabel = openLabel === label ? undefined : label;
	}

	function ariaCurrent(href: string) {
		return href === currentHref ? 'page' : undefined;
	}
</script>

<div class="accordion">
	{#each menu as parent (parent.label)}
		{#if isAccordionParent(parent)}
			{@const isOpen = openLabel === parent.label}
			{@const pages = getParentPages(parent)}
			{@const holdsCurrent = pages.some(({ href }) => href === currentHref)}
			<button
				class={['accordion__item', holdsCurrent && !isOpen && 'accordion__item--holds']}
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
					class="accordion__pages"
					transition:slide={{ duration: prefersReducedMotion.current ? 0 : 200 }}
				>
					{#each pages as page (page.href)}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- MENU builds its hrefs with resolve() -->
						<a
							class="accordion__item accordion__item--child"
							href={page.href}
							aria-current={ariaCurrent(page.href)}>{page.label}</a
						>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</div>
			{/if}
		{:else}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- MENU builds its hrefs with resolve() -->
			<a class="accordion__item" href={parent.href} aria-current={ariaCurrent(parent.href)}>
				<Icon name={parent.icon} />{parent.label}
			</a>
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
		padding: var(--space-6);
		font: var(--weight-semibold) var(--text-md) / 1.2 var(--font-sans);
		color: var(--text-on-dark);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
	}

	.accordion__item:hover {
		color: var(--text-on-dark);
	}

	/* A closed section holding the current page. */
	.accordion__item--holds {
		background: var(--neutral-800);
	}

	.accordion__item[aria-current='page'] {
		font-weight: var(--weight-bold);
		color: var(--neutral-900);
		background: var(--brand-yellow);
	}

	/* A page under a parent: regular weight, aligned with the parent's label (its padding, its icon
	   and the gap), so it doesn't read as an item missing its icon. */
	.accordion__item--child,
	.accordion__item--child[aria-current='page'] {
		padding-left: calc(2 * var(--space-6) + var(--icon-size));
		font-weight: var(--weight-regular);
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
