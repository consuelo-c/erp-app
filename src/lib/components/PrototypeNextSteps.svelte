<!-- PROTOTYPE, throwaway (#1230). Never merge to main. -->
<script lang="ts" module>
	import type { ComponentProps } from 'svelte';
	import type IconType from './Icon.svelte';

	export type NextStep = {
		label: string;
		icon: ComponentProps<typeof IconType>['name'];
		href?: string;
		onclick?: () => void;
	};
</script>

<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		steps: NextStep[];
		variant: string;
		place: 'inline' | 'pinned';
		context?: string;
	}

	let { steps, variant, place, context }: Props = $props();
</script>

{#snippet button(step: NextStep, index: number)}
	{@const kind = 0 === index ? 'step--primary' : 'step--secondary'}
	{#if step.href}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
		<a class="step {kind}" href={step.href}><Icon name={step.icon} />{step.label}</a>
	{:else}
		<button class="step {kind}" type="button" onclick={step.onclick}>
			<Icon name={step.icon} />{step.label}
		</button>
	{/if}
{/snippet}

{#if steps.length}
	<div class="steps steps--{place} steps--{variant}">
		{#if 'pinned' === place && 'C' === variant && context}
			<p class="steps__context">{context}</p>
		{/if}
		<div class="steps__row">
			{#each steps as step, index (step.label)}
				{@render button(step, index)}
			{/each}
		</div>
	</div>
{/if}

<style>
	/* stylelint-disable */
	.steps--inline {
		display: none;
	}

	.steps--inline .steps__row {
		display: flex;
		flex-direction: row-reverse;
		gap: var(--space-4);
	}

	.steps--pinned {
		position: sticky;
		bottom: var(--proto-bar-h, 0px);
		z-index: 25;
		padding: var(--space-5) var(--screen-pad-x) var(--space-5);
		background: var(--surface-card);
		border-top: var(--border-w-hair) solid var(--border-default);
		box-shadow: 0 -4px 16px rgb(0 0 0 / 6%);
	}

	.steps__row {
		display: flex;
		gap: var(--space-4);
	}

	.step {
		box-sizing: border-box;
		display: inline-flex;
		flex: 1;
		gap: var(--space-4);
		align-items: center;
		justify-content: center;
		min-height: 52px;
		padding: 0 var(--space-7);
		font: var(--weight-bold) 16px / 1.2 var(--font-sans);
		color: var(--brand-ink);
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		border-radius: var(--radius-card);
	}

	.step--primary {
		background: var(--action-primary-bg);
		border: var(--border-w) solid var(--action-primary-bg);
	}

	.step--primary:hover {
		background: var(--action-primary-bg-hover);
	}

	.step--secondary {
		font-weight: var(--weight-semibold);
		background: var(--surface-card);
		border: var(--border-w) solid var(--action-secondary-border);
	}

	.step--secondary:hover {
		background: var(--control-hover-bg);
	}

	/* A: primary takes more room, side by side */
	.steps--A.steps--pinned .step--primary {
		flex: 1.6;
	}

	/* B: stacked, primary on top, secondary a text button */
	.steps--B.steps--pinned .steps__row {
		flex-direction: column;
		gap: var(--space-1);
	}

	.steps--B.steps--pinned .step--secondary {
		min-height: 44px;
		border-color: transparent;
	}

	/* C: a context line above, buttons side by side */
	.steps__context {
		margin: 0 0 var(--space-4);
		font: var(--type-meta);
		color: var(--text-secondary);
	}

	@container (width >= 1024px) {
		.steps--pinned {
			display: none;
		}

		.steps--inline {
			display: block;
		}

		.steps--inline .step {
			flex: none;
			min-height: 44px;
			font-size: 15px;
		}
	}
</style>
