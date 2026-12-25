<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import type { PageProps } from './$types';
	import SettingsForm from '../SettingsForm.svelte';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Parámetros de nómina · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Parámetros de nómina" />
	{/snippet}

	<SettingsForm settings={data.settings} {form}>
		<Notice tone="warning">
			<p>
				⚠ Estos valores calculan toda la nómina. Un error aquí la desajusta: revisa cada cambio
				antes de guardar.
			</p>
			<p>
				Los porcentajes cambian por ley (el próximo cambio: 1 de julio de 2027). Para saber qué
				valores poner, usa la skill de nómina en Claude: genera la tabla con cada valor.
			</p>
		</Notice>
	</SettingsForm>
</Screen>

<style>
	p {
		margin: 0;
	}

	p + p {
		margin-top: var(--space-3);
	}
</style>
