<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Icon from './Icon.svelte';
	import Input from './Input.svelte';

	type Props = Omit<HTMLInputAttributes, 'type'> & {
		afterClear?: 'submit';
	};

	let { value = $bindable(), afterClear, ...rest }: Props = $props();

	let wrapper: HTMLSpanElement | undefined = $state();

	function clear() {
		const input = wrapper?.querySelector('input');
		if (!input) {
			return;
		}
		input.value = '';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.focus();
		if ('submit' === afterClear) {
			input.form?.requestSubmit();
		}
	}
</script>

<span class="search-input" bind:this={wrapper}>
	<Input {...rest} type="search" bind:value />
	{#if value}
		<button
			class="search-input__clear"
			type="button"
			aria-label="Limpiar"
			title="Limpiar"
			onclick={clear}
		>
			<Icon name="close" />
		</button>
	{/if}
</span>

<style>
	.search-input {
		position: relative;
		display: block;
	}

	.search-input :global(.input) {
		padding-right: var(--tap-min);
	}

	.search-input :global(.input)::-webkit-search-cancel-button {
		appearance: none;
	}

	.search-input__clear {
		position: absolute;
		top: 50%;
		right: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: var(--tap-min);
		min-height: var(--tap-min);
		padding: 0;
		margin: 0;
		color: var(--text-secondary);
		cursor: pointer;
		background: none;
		border: 0;
		translate: 0 -50%;
	}

	.search-input__clear:hover,
	.search-input__clear:focus-visible {
		color: var(--text-body);
	}
</style>
