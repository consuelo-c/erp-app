<script lang="ts" module>
	import type { MenuAction } from './ActionMenu.svelte';

	export type NextStepAction = Pick<
		MenuAction,
		'label' | 'href' | 'onclick' | 'disabled' | 'reason'
	>;
</script>

<script lang="ts">
	import Button from './Button.svelte';

	interface Props {
		context?: string;
		secondary?: NextStepAction | false;
		primary?: NextStepAction | false;
	}

	let { context, secondary, primary }: Props = $props();
</script>

{#snippet action(step: NextStepAction, variant: 'outlined' | 'primary')}
	<div class="next-step__action">
		<Button
			{variant}
			href={step.disabled ? undefined : step.href}
			disabled={step.disabled}
			onclick={step.onclick}
		>
			{step.label}
		</Button>
		{#if step.disabled && step.reason}
			<small class="next-step__reason">{step.reason}</small>
		{/if}
	</div>
{/snippet}

{#if primary || secondary}
	<section class="next-step" aria-label="Siguiente paso">
		{#if context}
			<p class="next-step__context">{context}</p>
		{/if}
		<div class="next-step__row">
			{#if secondary}{@render action(secondary, 'outlined')}{/if}
			{#if primary}{@render action(primary, 'primary')}{/if}
		</div>
	</section>
{/if}

<style>
	.next-step {
		padding-top: var(--space-8);
		margin-top: var(--space-10);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.next-step__context {
		margin: 0 0 var(--space-5);
		font: var(--type-meta);
		color: var(--text-secondary);
	}

	.next-step__row {
		display: flex;
		flex-direction: column-reverse;
		gap: var(--space-4);
	}

	.next-step__action :global(.btn) {
		min-height: 48px;
	}

	.next-step__reason {
		display: block;
		margin-top: var(--space-2);
		font: var(--type-meta);
		color: var(--text-secondary);
	}

	@container (width >= 1024px) {
		.next-step__row {
			display: grid;
			flex-direction: row;
			grid-auto-columns: var(--button-max-w);
			grid-auto-flow: column;
			justify-content: end;
		}
	}
</style>
