<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { allowedAction, ROLE_REFUSED } from '#lib/allows.ts';
	import Listing from './Listing.prototype.svelte';
	import { DEPOSITS_TO_RETURN, ME, PEOPLE, ROWS, type Role } from './mock.prototype.ts';

	const params = $derived(page.url.searchParams);
	const variant = $derived(params.get('variant') ?? 'A');
	const role = $derived(
		(['conductor', 'vendedor', 'gerente'].includes(params.get('rol') ?? '')
			? params.get('rol')
			: 'gerente') as Role
	);
	const from = $derived(params.get('desde') || undefined);
	const to = $derived(params.get('hasta') || undefined);
	const persona = $derived(params.get('persona') ?? '');
	const sort = $derived({
		column: 'date',
		direction: 'asc' === params.get('dir') ? ('asc' as const) : ('desc' as const)
	});

	const rows = $derived.by(() => {
		const me = ME[role];
		const visible = ROWS.filter((row) => {
			if ('gerente' !== role && row.from !== me && row.to !== me) return false;
			if ('gerente' === role && persona && row.from !== persona && row.to !== persona) return false;
			if (from && row.date < from) return false;
			if (to && row.date > to) return false;
			return true;
		});
		return visible.toSorted((a, b) =>
			'asc' === sort.direction ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)
		);
	});

	const refusals = $derived({
		mine: 'gerente' === role ? 'Usted es la caja: no tiene efectivo por entregar' : null,
		receive: 'conductor' === role ? 'Un conductor no recibe entregas' : null,
		count: 'gerente' === role ? null : ROLE_REFUSED
	});

	// The Cuadre refusal is the shared role-refused text, which allowedAction hides; the prototype
	// shows it disabled instead, so the reason can be seen.
	const menu: (MenuAction | false)[] = $derived([
		allowedAction(
			{ label: 'Mi efectivo', icon: 'wallet', group: 'money', href: resolve('/(app)/efectivo') + '/mi-efectivo' },
			refusals.mine
		),
		allowedAction(
			{ label: 'Recibir efectivo', icon: 'check', group: 'money', href: resolve('/(app)/efectivo') + '/recibir' },
			refusals.receive
		),
		null === refusals.count
			? { label: 'Cuadre', icon: 'clipboard-list', group: 'money', href: resolve('/(app)/efectivo') + '/cuadre' }
			: {
					label: 'Cuadre',
					icon: 'clipboard-list',
					group: 'money',
					disabled: true,
					reason: refusals.count
				}
	]);
	const enabled = $derived(menu.filter((action): action is MenuAction => !!action && !action.disabled));

	const countLabel = $derived(`${rows.length} ${1 === rows.length ? 'registro' : 'registros'}`);
</script>

<svelte:head>
	<title>Efectivo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Efectivo">
			{#snippet actions()}
				<ActionMenu actions={menu} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if 'C' === variant}
		<div class="primary-actions">
			{#each menu as action, index (index)}
				{#if action}
					<div class="primary-actions__item">
						{#if action.disabled}
							<Button variant="outlined" size="xl" disabled>{action.label}</Button>
							<span class="meta">{action.reason}</span>
						{:else}
							<Button variant={0 === enabled.indexOf(action) ? 'primary' : 'outlined'} size="xl" href={action.href}>
								{action.label}
							</Button>
						{/if}
					</div>
				{/if}
			{/each}
		</div>
	{/if}

	<ListSearchForm
		fieldNames={'gerente' === role ? ['persona'] : []}
		clearHref="{resolve('/(app)/efectivo')}?limpiar"
		dates={{ from, to }}
		kept={{ rol: params.get('rol') ?? undefined, variant: params.get('variant') ?? undefined }}
	>
		{#snippet fields()}
			{#if 'gerente' === role}
				<Field label="Persona" id="search-persona">
					<Select id="search-persona" name="persona" value={persona}>
						<option value="">Todas</option>
						{#each PEOPLE as person (person)}
							<option value={person}>{person}</option>
						{/each}
					</Select>
				</Field>
			{/if}
		{/snippet}
	</ListSearchForm>
	<ListCount>{countLabel} · Rol de prueba: {role}</ListCount>

	{#if 0 === rows.length}
		<p class="meta none">Ningún registro coincide con estos filtros.</p>
	{:else}
		<Listing {rows} {variant} {sort} depositsToReturn={DEPOSITS_TO_RETURN} />
		<Pagination current={1} count={1} />
	{/if}
</Screen>

<PrototypeSwitcher
	current={variant}
	variants={[
		{ key: 'A', name: 'Tabla decidida, totales al pie' },
		{ key: 'B', name: 'Totales arriba, cuadres aparte' },
		{ key: 'C', name: 'Acciones grandes, cuadres en banda' }
	]}
/>

<style>
	.none {
		padding: var(--space-12) 0;
		text-align: center;
	}

	.primary-actions {
		display: grid;
		gap: var(--space-4);
		margin-bottom: var(--space-8);
	}

	.primary-actions__item {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	@container (width >= 1024px) {
		.primary-actions {
			grid-template-columns: repeat(3, 1fr);
		}
	}
</style>
