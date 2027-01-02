<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		name: Parameters<typeof Icon>[1]['name'];
		label: string;
	}

	let { name, label }: Props = $props();
</script>

<span class="labelled-icon" role="img" aria-label={label} title={label}>
	<Icon {name} />
</span>

<style>
	.labelled-icon {
		display: inline-flex;
		align-items: center;
		vertical-align: middle;
	}
</style>
