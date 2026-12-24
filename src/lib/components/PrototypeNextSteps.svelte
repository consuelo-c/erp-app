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
		primary?: NextStep;
		secondary?: NextStep;
		context?: string;
	}

	let { primary, secondary, context }: Props = $props();
</script>

{#snippet button(step: NextStep, kind: string)}
	{#if step.href}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
		<a class="step {kind}" href={step.href}><Icon name={step.icon} />{step.label}</a>
	{:else}
		<button class="step {kind}" type="button" onclick={step.onclick}>
			<Icon name={step.icon} />{step.label}
		</button>
	{/if}
{/snippet}

{#if primary || secondary}
	<section class="steps" aria-label="Siguiente paso">
		{#if context}
			<p class="steps__context">{context}</p>
		{/if}
		<div class="steps__row">
			{#if secondary}{@render button(secondary, 'step--secondary')}{/if}
			{#if primary}{@render button(primary, 'step--primary')}{/if}
		</div>
	</section>
{/if}

<style>
	/* stylelint-disable */
	.steps {
		margin-top: var(--space-10);
		padding-top: var(--space-8);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.steps__context {
		margin: 0 0 var(--space-5);
		font: var(--type-meta);
		color: var(--text-secondary);
	}

	.steps__row {
		display: flex;
		flex-direction: column-reverse;
		gap: var(--space-4);
	}

	.step {
		box-sizing: border-box;
		display: inline-flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: center;
		min-height: 52px;
		padding: 0 var(--space-8);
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

	@container (width >= 1024px) {
		.steps {
			display: flex;
			flex-direction: column;
			align-items: flex-end;
		}

		.steps__row {
			flex-direction: row;
			justify-content: flex-end;
		}

		.step {
			min-width: 200px;
			max-width: var(--button-max-w);
		}
	}
</style>
