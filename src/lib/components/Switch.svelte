<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'type' | 'role'> & {
		label: string;
	};

	let { label, checked = $bindable(false), ...rest }: Props = $props();
</script>

<label class="switch">
	<input {...rest} type="checkbox" role="switch" bind:checked />
	<span class="switch__track" aria-hidden="true"></span>
	<span class="switch__label">{label}</span>
	<span class="switch__state">{checked ? 'Sí' : 'No'}</span>
</label>

<style>
	.switch {
		position: relative;
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: center;
		min-height: var(--tap-min);
		cursor: pointer;
	}

	.switch input {
		position: absolute;
		pointer-events: none;
		opacity: 0;
	}

	.switch__track {
		position: relative;
		box-sizing: border-box;
		flex: none;
		width: 56px;
		height: 32px;
		background: var(--surface-subtle);
		border: var(--border-w-strong) solid var(--control-border);
		border-radius: var(--radius-pill);
	}

	.switch__track::after {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 22px;
		height: 22px;
		content: '';
		background: var(--control-border);
		border-radius: var(--radius-round);
		transition: translate 0.15s;
	}

	.switch input:checked + .switch__track {
		background: var(--action-primary-bg);
		border-color: var(--border-strong);
	}

	.switch input:checked + .switch__track::after {
		background: var(--border-strong);
		translate: 24px 0;
	}

	.switch input:focus-visible + .switch__track {
		box-shadow: var(--focus-ring);
	}

	.switch__label {
		flex: 1;
		font: var(--type-form-label);
		color: var(--text-body);
	}

	.switch__state {
		min-width: 28px;
		font-size: var(--text-sm);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
	}

	.switch:has(input:disabled) {
		color: var(--disabled-fg);
		cursor: not-allowed;
	}

	.switch:has(input:disabled) .switch__label {
		color: var(--disabled-fg);
		text-decoration: line-through;
	}

	.switch input:disabled + .switch__track {
		background: var(--disabled-bg);
		border-color: var(--disabled-border);
		border-style: dashed;
	}

	.switch input:disabled + .switch__track::after {
		background: var(--disabled-border);
	}

	@media (prefers-reduced-motion: reduce) {
		.switch__track::after {
			transition: none;
		}
	}
</style>
