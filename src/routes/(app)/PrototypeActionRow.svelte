<script lang="ts" module>
	/* eslint-disable -- PROTOTYPE #770, never merged */
	// PROTOTYPE (ticket #770), throwaway: never merged. The action row under a detail's title.
	import type { ComponentProps } from 'svelte';
	import type Icon from '$lib/components/Icon.svelte';

	export type ProtoAction = {
		icon: ComponentProps<typeof Icon>['name'];
		label: string;
		short: string;
		href?: string;
		onclick?: () => void;
		primary?: boolean;
		// Used less often: behind «Más» in variant C.
		rare?: boolean;
	};

	export const PROTO_VARIANTS = {
		A: 'Solo íconos, tooltip; pantalla táctil: mantener presionado',
		B: 'Íconos con etiqueta debajo',
		C: 'Íconos frecuentes + «Más» + botón principal',
		D: '«Más» arriba a la derecha con todo; «Registrar pago» junto a Pagos'
	} as const;
	export type ProtoVariant = keyof typeof PROTO_VARIANTS;
</script>

<script lang="ts">
	/* eslint-disable -- PROTOTYPE #770, never merged */
	import IconComponent from '$lib/components/Icon.svelte';

	let { actions, variant }: { actions: ProtoAction[]; variant: ProtoVariant } = $props();

	let tip = $state<string | null>(null);
	let isMoreOpen = $state(false);
	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	let wasLongPress = false;

	function pressStart(event: PointerEvent, label: string) {
		if ('mouse' === event.pointerType) return;
		wasLongPress = false;
		pressTimer = setTimeout(() => {
			wasLongPress = true;
			tip = label;
		}, 450);
	}

	function pressEnd() {
		clearTimeout(pressTimer);
		setTimeout(() => (tip = null), 1500);
	}

	function guard(event: MouseEvent, action: ProtoAction) {
		if (wasLongPress) {
			event.preventDefault();
			wasLongPress = false;
			return;
		}
		action.onclick?.();
	}

	const iconActions = $derived(
		'A' === variant ? actions.filter((action) => !action.primary) : actions
	);
	const primary = $derived(actions.find((action) => action.primary));
	const frequent = $derived(actions.filter((action) => !action.rare && !action.primary));
	const rare = $derived(actions.filter((action) => action.rare));
</script>

{#snippet iconItem(action: ProtoAction, withLabel: boolean)}
	{#if action.href}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
		<a
			class="item"
			class:item--labelled={withLabel}
			class:item--primary={withLabel && action.primary}
			href={action.href}
			aria-label={action.label}
			data-tip={action.label}
			oncontextmenu={(event) => event.preventDefault()}
			onpointerdown={(event) => pressStart(event, action.label)}
			onpointerup={pressEnd}
			onpointercancel={pressEnd}
			onclick={(event) => guard(event, action)}
		>
			<IconComponent name={action.icon} />
			{#if withLabel}<span class="item__label">{action.short}</span>{/if}
		</a>
	{:else}
		<button
			type="button"
			class="item"
			class:item--labelled={withLabel}
			class:item--primary={withLabel && action.primary}
			aria-label={action.label}
			data-tip={action.label}
			oncontextmenu={(event) => event.preventDefault()}
			onpointerdown={(event) => pressStart(event, action.label)}
			onpointerup={pressEnd}
			onpointercancel={pressEnd}
			onclick={(event) => guard(event, action)}
		>
			<IconComponent name={action.icon} />
			{#if withLabel}<span class="item__label">{action.short}</span>{/if}
		</button>
	{/if}
{/snippet}

{#snippet moreMenu(items: ProtoAction[], isRightAligned: boolean)}
	<span class="more proto-more">
		<button
			type="button"
			class="item"
			aria-label="Más acciones"
			data-tip="Más acciones"
			aria-expanded={isMoreOpen}
			onclick={() => (isMoreOpen = !isMoreOpen)}
		>
			<IconComponent name="more" />
		</button>
		{#if isMoreOpen}
			<ul class="menu" class:menu--right={isRightAligned}>
				{#each items as action (action.label)}
					<li>
						{#if action.href}
							<a href={action.href}><IconComponent name={action.icon} />{action.label}</a>
						{:else}
							<button
								type="button"
								onclick={() => {
									isMoreOpen = false;
									action.onclick?.();
								}}><IconComponent name={action.icon} />{action.label}</button
							>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</span>
{/snippet}

{#if 'D' === variant}
	{@render moreMenu(actions, true)}
{:else}
	<div class="row row--{variant.toLowerCase()}">
		{#if 'A' === variant}
			{#each iconActions as action (action.label)}{@render iconItem(action, false)}{/each}
		{:else if 'B' === variant}
			{#each actions as action (action.label)}{@render iconItem(action, true)}{/each}
		{:else}
			{#each frequent as action (action.label)}{@render iconItem(action, false)}{/each}
			{#if rare.length}
				<span class="more">
					<button
						type="button"
						class="item"
						aria-label="Más acciones"
						data-tip="Más acciones"
						aria-expanded={isMoreOpen}
						onclick={() => (isMoreOpen = !isMoreOpen)}
					>
						<IconComponent name="more" />
					</button>
					{#if isMoreOpen}
						<ul class="menu">
							{#each rare as action (action.label)}
								<li>
									{#if action.href}
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
										<a href={action.href}><IconComponent name={action.icon} />{action.label}</a>
									{:else}
										<button
											type="button"
											onclick={() => {
												isMoreOpen = false;
												action.onclick?.();
											}}><IconComponent name={action.icon} />{action.label}</button
										>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</span>
			{/if}
			{#if primary}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype -->
				<a class="primary" href={primary.href}
					><IconComponent name={primary.icon} />{primary.short}</a
				>
			{/if}
		{/if}
	</div>
{/if}

{#if tip}
	<p class="touch-tip" role="status">{tip}</p>
{/if}

{#if 'A' === variant && primary}
	<!-- Variant A keeps the main action as a labelled button; rendered by the page at the bottom. -->
{/if}

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		align-items: center;
		padding-bottom: var(--space-6);
		margin-bottom: var(--space-6);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row--b {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(68px, 1fr));
	}

	.item {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		padding: 0;
		color: var(--text-body);
		text-decoration: none;
		cursor: pointer;
		user-select: none;
		background: var(--surface-subtle);
		border: 0;
		border-radius: var(--radius-round);
		-webkit-touch-callout: none;
	}

	.item--labelled {
		flex-direction: column;
		gap: var(--space-2);
		padding: var(--space-4) var(--space-2);
		border-radius: var(--radius-card);
	}

	.item--primary {
		background: var(--brand-yellow);
	}

	.item__label {
		font-size: var(--text-xs);
		line-height: 1.2;
		text-align: center;
	}

	/* The instant tooltip: no delay, on hover or keyboard focus. */
	@media (hover: hover) {
		.item:hover::after,
		.item:focus-visible::after {
			position: absolute;
			bottom: calc(100% + 6px);
			left: 50%;
			z-index: 10;
			padding: var(--space-2) var(--space-4);
			font-size: var(--text-sm);
			color: var(--brand-white);
			white-space: nowrap;
			pointer-events: none;
			content: attr(data-tip);
			background: var(--neutral-800);
			border-radius: var(--radius-sm);
			transform: translateX(-50%);
		}
	}

	.more {
		position: relative;
	}

	.menu {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		z-index: 20;
		min-width: 230px;
		padding: var(--space-2);
		margin: 0;
		list-style: none;
		background: var(--surface-card);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-dialog);
	}

	/* Variant D: the header's actions pushed to its right edge. */
	:global(.screen-header__actions:has(.proto-more)) {
		justify-content: flex-end;
	}

	.menu--right {
		right: 0;
		left: auto;
	}

	.menu a,
	.menu button {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		width: 100%;
		padding: var(--space-5) var(--space-6);
		font: inherit;
		color: var(--text-body);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.primary {
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-8);
		margin-left: auto;
		font-weight: 600;
		color: var(--text-on-accent);
		text-decoration: none;
		background: var(--brand-yellow);
		border-radius: var(--radius-pill);
	}

	.touch-tip {
		position: fixed;
		bottom: 90px;
		left: 50%;
		z-index: 50;
		padding: var(--space-4) var(--space-8);
		margin: 0;
		color: var(--brand-white);
		background: var(--neutral-800);
		border-radius: var(--radius-pill);
		transform: translateX(-50%);
	}
</style>
