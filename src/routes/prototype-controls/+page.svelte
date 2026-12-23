<!--
	PROTOTYPE, throwaway (#1213, map #1212). Never merge to main.
	Three directions for the controls, labels, badges, links and type scale, switchable via ?variant=A|B|C.
	A: Outlined tiles (the #1173 direction, literal). B: Segmented, square controls vs pill badges. C: Raised keys, flag badges.
-->
<script lang="ts">
	import { page } from '$app/state';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';

	const VARIANTS = [
		{ key: 'A', name: 'Outlined tiles' },
		{ key: 'B', name: 'Segmented, square vs pill' },
		{ key: 'C', name: 'Raised keys, flag badges' },
		{ key: 'B2', name: 'B, selected: ink outline' },
		{ key: 'B3', name: 'B, selected: slate tint' },
		{ key: 'B4', name: 'B, selected: sand tint' }
	];

	const variant = $derived(
		VARIANTS.some((option) => option.key === page.url.searchParams.get('variant'))
			? (page.url.searchParams.get('variant') as string)
			: 'A'
	);

	const STATES = ['resting', 'hover', 'pressed', 'selected', 'focus', 'disabled', 'error'];
	const STATUSES = [
		['draft', 'Borrador'],
		['confirmed', 'Confirmado'],
		['picked', 'Alistado'],
		['out-delivery', 'En entrega'],
		['delivered', 'Entregado'],
		['out-pickup', 'En recogida'],
		['completed', 'Completado'],
		['cancelled', 'Cancelado']
	];

	let concept = $state('Abono');
	let method = $state('Efectivo');
	let onlyIncidents = $state(false);
	let filters = $state({ Entregas: true, Recogidas: true, Otros: false });

	const BRAND_NOTES: Record<string, string[]> = Object.fromEntries([
		[
			'A',
			[
				'New neutral: neutral-500 #8A8A8A (3.45:1 on white, 3.2:1 on #F7F7F7) for control borders. neutral-400 #A3A3A3 is 2.5:1 and fails.',
				'New yellow-pressed #E0B600 beside brand-yellow-hover.',
				'Confirmado tint: brand-yellow-tint fill + brand-yellow 1px border. brand-yellow usage note changes: "action and the Confirmado border".',
				'Font, weights (500 now used on controls), voice: unchanged.'
			]
		],
		[
			'B',
			[
				'Same neutral-500 #8A8A8A and yellow-pressed #E0B600 as A.',
				'Links become ink with a 2px brand-yellow underline (yellow as a rule, already allowed). Blue leaves the brand except info messages: a usage-note change the website inherits.',
				'Radius: controls take radius-input (10px), the pill (20px) is reserved for status. A new rule in the brand "Forma" section.',
				'Font and voice unchanged.'
			]
		],
		[
			'C',
			[
				'Same neutral-500 #8A8A8A, plus neutral-600 #6B6B6B as the key edge.',
				'Uppercase tracked labels: a new type rule (Work Sans 600, +0.04em). The website would inherit it for its section kickers.',
				'Badges lose their pill: radius-sm 6px with a 3px left flag in the strong color.',
				'Voice unchanged.'
			]
		]
	]);

	const SELECTED_NOTES: Record<string, string[]> = {
		B2: ['Selected: white fill, 2px ink border, 600 weight, ✓. No new hue.'],
		B3: [
			'New hue "selection": slate #3E5C8F (6.6:1 on white) with tint #E8EDF5. A brand token the website can use for its active nav/tabs. Greyer than info blue #1D4ED8, but still blue family.'
		],
		B4: [
			'New hue "selection": sand #7A5A2E (6.3:1 on white) with tint #F4ECDF, kin to the existing surface-canvas #EFEAE0. Warm, far from every status hue; a brand token the website inherits.'
		]
	};
</script>

<svelte:head><title>PROTOTYPE · controls #1213</title></svelte:head>

<div class={['proto', `v-${variant.charAt(0)}`, `sel-${variant}`]}>
	<header class="proto__top">
		<p class="proto__tag">PROTOTYPE · #1213 · variant {variant}</p>
		<h1 class="title-screen">Pedido #1042</h1>
		<p class="meta">Screen title vs section title below: the step the type scale is judged on.</p>
	</header>

	<section class="sheet">
		<h2 class="title-section">Controls, every state</h2>

		<div class="state-grid">
			<span></span>
			{#each STATES as state (state)}<span class="state-name">{state}</span>{/each}

			<span class="row-name">Chip</span>
			{#each STATES as state (state)}
				<span>
					<span
						class={[
							'chip',
							`is-${state}`,
							'selected' === state && 'chip--on',
							'error' === state && 'chip--error'
						]}
					>
						{#if 'selected' === state}<span class="check">✓</span>{/if}Recogidas
					</span>
				</span>
			{/each}

			<span class="row-name">Choice segment</span>
			{#each STATES as state (state)}
				<span>
					<span
						class={[
							'seg-demo',
							`is-${state}`,
							'selected' === state && 'seg--on',
							'error' === state && 'seg--error'
						]}
					>
						{#if 'selected' === state}<span class="check">✓</span>{/if}Abono
					</span>
				</span>
			{/each}

			<span class="row-name">Primary</span>
			{#each STATES as state (state)}
				<span>
					{#if 'selected' !== state && 'error' !== state}
						<span class={['btn', `is-${state}`]}>Guardar</span>
					{/if}
				</span>
			{/each}

			<span class="row-name">Secondary</span>
			{#each STATES as state (state)}
				<span>
					{#if 'selected' !== state && 'error' !== state}
						<span class={['btn btn--secondary', `is-${state}`]}>Cancelar</span>
					{/if}
				</span>
			{/each}

			<span class="row-name">IconButton</span>
			{#each STATES as state (state)}
				<span>
					{#if 'selected' !== state && 'error' !== state}
						<span class={['icon-btn', `is-${state}`]} aria-label="Más acciones">⋯</span>
					{/if}
				</span>
			{/each}

			<span class="row-name">ListAction</span>
			{#each STATES as state (state)}
				<span>
					{#if 'selected' !== state && 'error' !== state}
						<span class={['list-action', `is-${state}`]}>+ Nueva cotización</span>
					{/if}
				</span>
			{/each}

			<span class="row-name">Pagination</span>
			{#each STATES as state (state)}
				<span>
					{#if 'error' !== state}
						<span class={['page-btn', `is-${state}`, 'selected' === state && 'page-btn--on']}>
							{'disabled' === state ? '‹ Anterior' : '3'}
						</span>
					{/if}
				</span>
			{/each}
		</div>
	</section>

	<section class="sheet">
		<h2 class="title-section">Badges and the status ramp</h2>
		<div class="badge-row">
			{#each STATUSES as [tone, label] (tone)}
				<span class={['badge', `badge--${tone}`]}>{label}</span>
			{/each}
		</div>
		<p class="meta">Next to chips, so a badge can be told from a control:</p>
		<div class="badge-row">
			<span class="badge badge--confirmed">Confirmado</span>
			<span class="chip">Solo con novedad</span>
			<span class="chip chip--on"><span class="check">✓</span>Confirmados</span>
			<span class="badge badge--delivered">Entregado</span>
		</div>
	</section>

	<section class="sheet">
		<h2 class="title-section">Links and card links</h2>
		<p class="body">
			Pagado con <a class="link" href="#pago">Pago del 12 dic</a>; el cliente es
			<a class="link" href="#cliente">Laura Restrepo</a>.
		</p>
		<a class="card-link" href="#pedido">
			<span>
				<strong>#1042 · Laura Restrepo</strong>
				<span class="meta">Sáb 27 dic · Entrega 8:00 · Envigado</span>
			</span>
			<span class="badge badge--confirmed">Confirmado</span>
			<span class="chevron" aria-hidden="true">›</span>
		</a>
		<a class="card-link is-hover" href="#pedido">
			<span>
				<strong>#1043 · Finca El Retiro</strong>
				<span class="meta">Dom 28 dic · Recogida 14:00 · hover state</span>
			</span>
			<span class="badge badge--out-pickup">En recogida</span>
			<span class="chevron" aria-hidden="true">›</span>
		</a>
	</section>

	<section class="sheet">
		<h2 class="title-section">Link options (yellow underline, more obvious)</h2>
		{#each [['L1', 'Bold ink, 3px underline'], ['L2', 'Marker band'], ['L3', 'Underline + arrow'], ['L4', 'Sand text + underline']] as [key, name] (key)}
			<p class="body link-option">
				<span class="row-name">{key} · {name}</span>
				Pagado con <a class={['link', `link--${key}`]} href="#pago">Pago del 12 dic</a>; el cliente
				es
				<a class={['link', `link--${key}`]} href="#cliente">Laura Restrepo</a>. Hover:
				<a class={['link', `link--${key}`, 'is-hover']} href="#cliente">Laura Restrepo</a>
			</p>
		{/each}
	</section>

	<div class="context">
		<section class="phone">
			<p class="proto__tag">In context · /pagos (390px)</p>
			<h1 class="title-screen">Registrar pago</h1>
			<form class="form" onsubmit={(event) => event.preventDefault()}>
				<fieldset class="group">
					<legend class="label">¿Qué vas a registrar?</legend>
					<div class="seg">
						{#each ['Abono', 'Saldo', 'Depósito'] as option (option)}
							<label class={['seg__item', concept === option && 'seg--on']}>
								<input type="radio" name="concept" value={option} bind:group={concept} />
								{#if concept === option}<span class="check">✓</span>{/if}{option}
							</label>
						{/each}
					</div>
				</fieldset>
				<fieldset class="group">
					<legend class="label">Método</legend>
					<div class="seg">
						{#each ['Efectivo', 'Transferencia', 'Nequi'] as option (option)}
							<label class={['seg__item', method === option && 'seg--on']}>
								<input type="radio" name="method" value={option} bind:group={method} />
								{#if method === option}<span class="check">✓</span>{/if}{option}
							</label>
						{/each}
					</div>
				</fieldset>
				<label class="group">
					<span class="label">Valor</span>
					<input class="input" inputmode="numeric" value="$ 350.000" />
				</label>
				<div class="actions">
					<button class="btn" type="submit">Guardar pago</button>
					<button class="btn btn--secondary" type="button">Cancelar</button>
				</div>
			</form>
		</section>

		<section class="phone">
			<p class="proto__tag">In context · /pedidos (390px)</p>
			<div class="list-head">
				<h1 class="title-screen">Pedidos</h1>
				<button class="list-action" type="button">+ Nuevo pedido</button>
			</div>
			<div class="toolbar">
				<input class="input" placeholder="Cliente o número" />
				<button class="btn btn--secondary btn--inline" type="button">Buscar</button>
			</div>
			<div class="chip-row">
				<label class={['chip', onlyIncidents && 'chip--on']}>
					<input type="checkbox" bind:checked={onlyIncidents} />
					{#if onlyIncidents}<span class="check">✓</span>{/if}Solo con novedad
				</label>
				{#each Object.keys(filters) as key (key)}
					<label class={['chip', filters[key as keyof typeof filters] && 'chip--on']}>
						<input type="checkbox" bind:checked={filters[key as keyof typeof filters]} />
						{#if filters[key as keyof typeof filters]}<span class="check">✓</span>{/if}{key}
					</label>
				{/each}
			</div>
			{#each [['1042', 'Laura Restrepo', 'confirmed', 'Confirmado'], ['1043', 'Finca El Retiro', 'out-delivery', 'En entrega'], ['1044', 'Colegio San José', 'confirmed', 'Confirmado'], ['1045', 'Andrés Gómez', 'completed', 'Completado']] as [number, client, tone, label] (number)}
				<a class="card-link" href="#pedido">
					<span>
						<strong>#{number} · {client}</strong>
						<span class="meta">Sáb 27 dic · $ 1.250.000</span>
					</span>
					<span class={['badge', `badge--${tone}`]}>{label}</span>
					<span class="chevron" aria-hidden="true">›</span>
				</a>
			{/each}
			<div class="pager">
				<span class="page-btn is-disabled">‹ Anterior</span>
				<span class="page-btn page-btn--on">1</span>
				<span class="page-btn">2</span>
				<span class="page-btn">3</span>
				<span class="page-btn">Siguiente ›</span>
			</div>
		</section>

		<section class="phone">
			<p class="proto__tag">In context · /pedidos/[id] totals (F5, F11, F18)</p>
			<h1 class="title-screen">Pedido #1042</h1>
			<p class="meta">
				<span class="badge badge--confirmed">Confirmado</span> · Sáb 27 dic ·
				<a class="link" href="#cliente">Laura Restrepo</a>
			</p>
			<h2 class="title-section">Totales</h2>
			<dl class="totals">
				<dt>Total</dt>
				<dd>$ 1.250.000</dd>
				<dt>Pagado</dt>
				<dd>$ 900.000</dd>
				<dt>Saldo</dt>
				<dd><strong>$ 350.000</strong></dd>
			</dl>
			<div class="actions">
				<a class="btn" href="#pagos">Cobrar $ 350.000</a>
				<a class="btn btn--secondary" href="#pagos">Devolver depósito $ 200.000</a>
			</div>
			<h2 class="title-section">Productos</h2>
			<p class="body">Sillas Tiffany blancas × 80 · Mesas redondas × 10</p>
		</section>
	</div>

	<section class="sheet">
		<h2 class="title-section">What variant {variant} asks of the brand</h2>
		<ul class="body">
			{#each [...BRAND_NOTES[variant.charAt(0)], ...(SELECTED_NOTES[variant] ?? [])] as note (note)}<li>
					{note}
				</li>{/each}
		</ul>
	</section>
</div>

<PrototypeSwitcher variants={VARIANTS} current={variant} />

<style>
	/* stylelint-disable */
	.proto {
		--n500: #8a8a8a;
		--yellow-pressed: #e0b600;
		--hover-fill: #efefef;
		--pressed-fill: #e5e5e5;
		--focus: 0 0 0 2px #fff, 0 0 0 4px var(--brand-ink);
		box-sizing: border-box;
		max-width: 1280px;
		padding: 24px 24px 96px;
		margin: 0 auto;
		font: var(--type-body);
		color: var(--text-body);
	}

	.proto__top {
		margin-bottom: 24px;
	}

	.proto__tag {
		margin: 0 0 8px;
		font:
			600 11px/1.2 ui-monospace,
			monospace;
		color: #7c3aed;
		letter-spacing: 0.04em;
	}

	.sheet,
	.phone {
		padding: 20px;
		margin-bottom: 24px;
		border: 1px dashed #c4b5fd;
		border-radius: 12px;
	}

	.state-grid {
		display: grid;
		grid-template-columns: 130px repeat(7, 1fr);
		gap: 14px 10px;
		align-items: center;
	}

	.state-name,
	.row-name {
		font: 600 12px/1.2 var(--font-sans);
		color: var(--text-secondary);
	}

	.badge-row,
	.chip-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		margin: 10px 0;
	}

	.context {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(390px, 1fr));
		gap: 24px;
	}

	.phone {
		max-width: 390px;
	}

	.form {
		display: flex;
		flex-direction: column;
	}

	.group {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 0;
		margin: 0;
		border: 0;
	}

	.actions {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 20px;
	}

	.list-head,
	.toolbar {
		display: flex;
		gap: 10px;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 12px;
	}

	.toolbar .input {
		flex: 1;
	}

	.pager {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 12px;
	}

	.totals {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 6px;
		margin: 0;
	}

	.totals dd {
		margin: 0;
		font: var(--type-amount);
		text-align: right;
	}

	.input {
		box-sizing: border-box;
		min-height: 48px;
		padding: 12px 14px;
		font: var(--type-input);
		color: var(--text-body);
		border: 1.5px solid var(--n500);
		border-radius: var(--radius-input);
	}

	input[type='radio'],
	input[type='checkbox'] {
		position: absolute;
		pointer-events: none;
		opacity: 0;
	}

	.check {
		margin-right: 6px;
		font-weight: 700;
	}

	.chevron {
		font-size: 24px;
		line-height: 1;
		color: var(--text-secondary);
	}

	.meta {
		margin: 4px 0;
		font: var(--type-meta);
		color: var(--text-secondary);
	}

	.body {
		margin: 8px 0;
	}

	/* ---------- shared control behavior ---------- */
	.chip,
	.seg-demo,
	.seg__item,
	.btn,
	.icon-btn,
	.list-action,
	.page-btn,
	.card-link {
		position: relative;
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-family: var(--font-sans);
		color: var(--text-body);
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		user-select: none;
	}

	.chip:has(input:focus-visible),
	.seg__item:has(input:focus-visible),
	.is-focus,
	.btn:focus-visible,
	.list-action:focus-visible,
	.card-link:focus-visible {
		outline: none;
		box-shadow: var(--focus);
	}

	.is-disabled {
		color: var(--text-disabled) !important;
		cursor: default;
		background: var(--neutral-50) !important;
		border-color: var(--border-default) !important;
		box-shadow: none !important;
	}

	/* ---------- primary button, same base in all variants ---------- */
	.btn {
		width: 100%;
		min-height: 48px;
		padding: 0 16px;
		font: var(--type-button);
		color: var(--action-primary-fg);
		background: var(--action-primary-bg);
		border: 1.5px solid var(--action-primary-bg);
		border-radius: var(--radius-card);
	}

	.btn:hover,
	.btn.is-hover {
		background: var(--action-primary-bg-hover);
		border-color: var(--action-primary-bg-hover);
	}

	.btn:active,
	.btn.is-pressed {
		background: var(--yellow-pressed);
		border-color: var(--yellow-pressed);
	}

	.btn--inline {
		width: auto;
	}

	.state-grid .btn {
		width: auto;
	}

	.list-action {
		min-height: 44px;
		padding: 0 14px;
		font: 600 15px/1.2 var(--font-sans);
		color: var(--action-primary-fg);
		background: var(--action-primary-bg);
		border: 0;
		border-radius: var(--radius-input);
	}

	.list-action:hover,
	.list-action.is-hover {
		background: var(--action-primary-bg-hover);
	}

	.list-action:active,
	.list-action.is-pressed {
		background: var(--yellow-pressed);
	}

	.icon-btn {
		width: 44px;
		height: 44px;
		font-size: 22px;
		border-radius: var(--radius-input);
	}

	.icon-btn:hover,
	.icon-btn.is-hover {
		background: var(--hover-fill);
	}

	.icon-btn:active,
	.icon-btn.is-pressed {
		background: var(--pressed-fill);
	}

	.icon-btn.is-disabled {
		background: transparent !important;
	}

	.link {
		color: var(--link);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.link:hover {
		color: var(--link-hover);
		text-decoration-thickness: 2px;
	}

	.card-link {
		display: flex;
		gap: 10px;
		justify-content: flex-start;
		min-height: 64px;
		padding: 10px 12px 10px 16px;
		margin-top: 8px;
		white-space: normal;
		background: var(--surface-card);
		border: 1.5px solid var(--border-default);
		border-radius: var(--radius-card);
	}

	.card-link > span:first-child {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.card-link:hover,
	.card-link.is-hover {
		border-color: var(--n500);
	}

	.card-link:active {
		background: var(--neutral-50);
		border-color: var(--brand-ink);
	}

	/* ===================== A: Outlined tiles ===================== */
	.v-A .title-screen {
		margin: 0 0 4px;
		font: 700 24px/1.2 var(--font-sans);
	}

	.v-A .title-section {
		margin: 24px 0 10px;
		font: 700 19px/1.25 var(--font-sans);
	}

	.v-A .label {
		padding: 0;
		margin-bottom: 8px;
		font: 600 14px/1.3 var(--font-sans);
		color: var(--text-body);
	}

	.v-A .group + .group {
		margin-top: 24px;
	}

	.v-A .chip,
	.v-A .seg-demo,
	.v-A .seg__item,
	.v-A .page-btn {
		min-height: 44px;
		padding: 0 16px;
		font: 500 15px/1.2 var(--font-sans);
		background: var(--surface-subtle);
		border: 1.5px solid var(--n500);
		border-radius: var(--radius-chip);
	}

	.v-A .seg {
		display: grid;
		grid-auto-columns: 1fr;
		grid-auto-flow: column;
		gap: 8px;
	}

	.v-A .seg__item,
	.v-A .seg-demo {
		min-height: 48px;
		border-radius: var(--radius-input);
	}

	.v-A .chip:hover,
	.v-A .seg__item:hover,
	.v-A .page-btn:hover,
	.v-A .is-hover:is(.chip, .seg-demo, .page-btn) {
		background: var(--hover-fill);
		border-color: var(--brand-ink);
	}

	.v-A .chip:active,
	.v-A .seg__item:active,
	.v-A .is-pressed:is(.chip, .seg-demo, .page-btn) {
		background: var(--pressed-fill);
		border-color: var(--brand-ink);
	}

	.v-A .chip--on,
	.v-A .seg--on,
	.v-A .page-btn--on {
		font-weight: 600;
		color: #fff !important;
		background: var(--brand-ink) !important;
		border-color: var(--brand-ink) !important;
	}

	.v-A .chip--error,
	.v-A .seg--error {
		color: var(--error-fg);
		background: var(--error-bg);
		border-color: var(--error-fg);
	}

	.v-A .btn--secondary {
		font: 600 16px/1.2 var(--font-sans);
		color: var(--text-body);
		background: transparent;
		border-color: var(--n500);
	}

	.v-A .btn--secondary:hover,
	.v-A .btn--secondary.is-hover {
		background: var(--hover-fill);
		border-color: var(--brand-ink);
	}

	.v-A .btn--secondary:active,
	.v-A .btn--secondary.is-pressed {
		background: var(--pressed-fill);
		border-color: var(--brand-ink);
	}

	.v-A .badge {
		display: inline-block;
		padding: 3px 10px;
		font: 600 12px/1.2 var(--font-sans);
		border: 1px solid transparent;
		border-radius: var(--radius-pill);
	}

	/* ===================== B: Segmented, square controls vs pill badges ===================== */
	.v-B .title-screen {
		margin: 0 0 4px;
		font: 700 26px/1.15 var(--font-sans);
	}

	.v-B .title-section {
		margin: 28px 0 10px;
		font: 700 20px/1.25 var(--font-sans);
	}

	.v-B .label {
		padding: 0;
		margin-bottom: 8px;
		font: 500 15px/1.3 var(--font-sans);
		color: var(--text-body);
	}

	.v-B .group + .group {
		margin-top: 24px;
	}

	.v-B .chip,
	.v-B .page-btn,
	.v-B .seg-demo {
		min-height: 44px;
		padding: 0 14px;
		font: 500 15px/1.2 var(--font-sans);
		background: var(--surface-subtle);
		border: 1.5px solid var(--n500);
		border-radius: var(--radius-md);
	}

	.v-B .seg {
		display: grid;
		grid-auto-columns: 1fr;
		grid-auto-flow: column;
	}

	.v-B .seg__item {
		min-height: 48px;
		padding: 0 8px;
		margin-left: -1.5px;
		font: 500 15px/1.2 var(--font-sans);
		background: var(--surface-subtle);
		border: 1.5px solid var(--n500);
		border-radius: 0;
	}

	.v-B .seg__item:first-child {
		margin-left: 0;
		border-radius: var(--radius-input) 0 0 var(--radius-input);
	}

	.v-B .seg__item:last-child {
		border-radius: 0 var(--radius-input) var(--radius-input) 0;
	}

	.v-B .seg__item:hover,
	.v-B .seg__item.seg--on,
	.v-B .seg__item:has(input:focus-visible) {
		z-index: 1;
	}

	.v-B .chip:hover,
	.v-B .seg__item:hover,
	.v-B .page-btn:hover,
	.v-B .is-hover:is(.chip, .seg-demo, .page-btn) {
		background: var(--hover-fill);
	}

	.v-B .chip:hover,
	.v-B .page-btn:hover,
	.v-B .is-hover:is(.chip, .seg-demo, .page-btn) {
		border-color: var(--brand-ink);
	}

	.v-B .chip:active,
	.v-B .seg__item:active,
	.v-B .is-pressed:is(.chip, .seg-demo, .page-btn) {
		background: var(--pressed-fill);
	}

	.v-B .chip--on,
	.v-B .seg--on,
	.v-B .page-btn--on {
		font-weight: 600;
		color: #fff !important;
		background: var(--brand-ink) !important;
		border-color: var(--brand-ink) !important;
	}

	.v-B .chip--error,
	.v-B .seg--error {
		color: var(--error-fg);
		background: var(--error-bg);
		border-color: var(--error-fg);
	}

	.v-B .btn--secondary {
		font: 600 16px/1.2 var(--font-sans);
		color: var(--text-body);
		text-decoration: underline;
		text-decoration-color: transparent;
		text-underline-offset: 4px;
		background: transparent;
		border-color: transparent;
	}

	.v-B .btn--secondary:hover,
	.v-B .btn--secondary.is-hover {
		text-decoration-color: var(--brand-ink);
		background: var(--hover-fill);
		border-color: transparent;
	}

	.v-B .btn--secondary:active,
	.v-B .btn--secondary.is-pressed {
		background: var(--pressed-fill);
		border-color: transparent;
	}

	.v-B .toolbar .btn--secondary {
		border-color: var(--n500);
	}

	.v-B .link {
		color: var(--text-body);
		text-decoration: underline 2px var(--brand-yellow);
		text-underline-offset: 3px;
	}

	.v-B .link:hover {
		text-decoration-color: var(--brand-ink);
	}

	.v-B .card-link:hover,
	.v-B .card-link.is-hover {
		background: var(--surface-subtle);
	}

	.v-B .badge {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		padding: 3px 10px 3px 8px;
		font: 600 12px/1.2 var(--font-sans);
		border: 1px solid transparent;
		border-radius: 999px;
	}

	.v-B .badge::before {
		width: 7px;
		height: 7px;
		content: '';
		background: currentcolor;
		border-radius: 50%;
	}

	.v-B .badge--confirmed::before {
		background: #b38f00;
	}

	/* ===================== C: Raised keys, flag badges ===================== */
	.v-C .title-screen {
		padding-bottom: 8px;
		margin: 0 0 6px;
		font: 700 24px/1.2 var(--font-sans);
		border-bottom: 3px solid var(--brand-yellow);
	}

	.v-C .title-section {
		margin: 26px 0 10px;
		font: 700 18px/1.25 var(--font-sans);
	}

	.v-C .label {
		padding: 0;
		margin-bottom: 8px;
		font: 600 13px/1.3 var(--font-sans);
		color: var(--text-body);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.v-C .group + .group {
		margin-top: 22px;
	}

	.v-C .chip,
	.v-C .seg-demo,
	.v-C .seg__item,
	.v-C .page-btn,
	.v-C .btn--secondary {
		min-height: 44px;
		padding: 0 16px;
		font: 500 15px/1.2 var(--font-sans);
		background: var(--surface-subtle);
		border: 1.5px solid var(--n500);
		border-bottom: 3px solid var(--neutral-600);
		border-radius: var(--radius-input);
	}

	.v-C .seg {
		display: grid;
		grid-auto-columns: 1fr;
		grid-auto-flow: column;
		gap: 8px;
	}

	.v-C .seg__item,
	.v-C .seg-demo {
		min-height: 48px;
	}

	.v-C .chip:hover,
	.v-C .seg__item:hover,
	.v-C .page-btn:hover,
	.v-C .btn--secondary:hover,
	.v-C .is-hover:is(.chip, .seg-demo, .page-btn, .btn--secondary) {
		background: var(--hover-fill);
		border-color: var(--brand-ink);
	}

	.v-C .chip:active,
	.v-C .seg__item:active,
	.v-C .page-btn:active,
	.v-C .btn--secondary:active,
	.v-C .is-pressed:is(.chip, .seg-demo, .page-btn, .btn--secondary) {
		background: var(--pressed-fill);
		border-color: var(--brand-ink);
		border-bottom-width: 1.5px;
		transform: translateY(1.5px);
	}

	.v-C .btn--secondary {
		font-weight: 600;
		color: var(--text-body);
	}

	.v-C .chip--on,
	.v-C .seg--on,
	.v-C .page-btn--on {
		font-weight: 600;
		color: #fff !important;
		background: var(--brand-ink) !important;
		border-color: var(--neutral-900) !important;
		border-bottom-width: 1.5px !important;
		transform: translateY(1.5px);
	}

	.v-C .chip--error,
	.v-C .seg--error {
		color: var(--error-fg);
		background: var(--error-bg);
		border-color: var(--error-fg);
	}

	.v-C .btn {
		border-bottom: 3px solid var(--yellow-pressed);
	}

	.v-C .btn:active,
	.v-C .btn.is-pressed {
		border-bottom-width: 1.5px;
		transform: translateY(1.5px);
	}

	.v-C .badge {
		display: inline-block;
		padding: 3px 8px 3px 7px;
		font: 700 11px/1.2 var(--font-sans);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		border: 0;
		border-left: 3px solid currentcolor;
		border-radius: var(--radius-sm);
	}

	.v-C .badge--confirmed {
		border-left-color: var(--brand-yellow) !important;
	}

	/* ---------- link options ---------- */
	.link-option {
		display: flex;
		flex-wrap: wrap;
		gap: 0 6px;
		align-items: baseline;
		padding: 10px 0;
		border-bottom: 1px solid var(--border-default);
	}

	.link-option .row-name {
		flex: 0 0 200px;
	}

	.proto .link--L1 {
		font-weight: 600;
		color: var(--brand-ink);
		text-decoration: underline 3px var(--brand-yellow);
		text-underline-offset: 3px;
	}

	.proto .link--L1:hover,
	.proto .link--L1.is-hover {
		text-decoration-color: var(--brand-ink);
	}

	.proto .link--L2 {
		padding: 0 2px;
		font-weight: 600;
		color: var(--brand-ink);
		text-decoration: none;
		background: linear-gradient(transparent 62%, var(--brand-yellow) 62%);
		border-radius: 2px;
	}

	.proto .link--L2:hover,
	.proto .link--L2.is-hover {
		background: var(--brand-yellow);
	}

	.proto .link--L3 {
		font-weight: 600;
		color: var(--brand-ink);
		text-decoration: underline 2px var(--brand-yellow);
		text-underline-offset: 3px;
	}

	.proto .link--L3::after {
		display: inline-block;
		margin-left: 3px;
		content: '→';
	}

	.proto .link--L3:hover::after,
	.proto .link--L3.is-hover::after {
		transform: translateX(2px);
	}

	.proto .link--L3:hover,
	.proto .link--L3.is-hover {
		text-decoration-color: var(--brand-ink);
	}

	.proto .link--L4 {
		font-weight: 600;
		color: #7a5a2e;
		text-decoration: underline 2px var(--brand-yellow);
		text-underline-offset: 3px;
	}

	.proto .link--L4:hover,
	.proto .link--L4.is-hover {
		color: #5e4321;
		text-decoration-color: #7a5a2e;
	}

	/* ---------- B2-B4: softer selected ---------- */
	.proto.sel-B2 :is(.chip--on, .seg--on, .page-btn--on) {
		color: var(--brand-ink) !important;
		background: #fff !important;
		border-color: var(--brand-ink) !important;
		box-shadow: inset 0 0 0 1px var(--brand-ink);
	}

	.proto.sel-B3 :is(.chip--on, .seg--on, .page-btn--on) {
		color: #2b4170 !important;
		background: #e8edf5 !important;
		border-color: #3e5c8f !important;
		box-shadow: inset 0 0 0 1px #3e5c8f;
	}

	.proto.sel-B4 :is(.chip--on, .seg--on, .page-btn--on) {
		color: #5e4321 !important;
		background: #f4ecdf !important;
		border-color: #7a5a2e !important;
		box-shadow: inset 0 0 0 1px #7a5a2e;
	}

	/* ---------- status ramp (all variants), Confirmado as the pale yellow tint ---------- */
	.badge--draft {
		color: var(--status-draft-fg);
		background: var(--status-draft-bg);
		border-color: var(--border-default) !important;
	}

	.badge--confirmed {
		color: var(--brand-ink);
		background: var(--brand-yellow-tint);
		border-color: var(--brand-yellow) !important;
	}

	.badge--picked {
		color: var(--status-picked-fg);
		background: var(--status-picked-bg);
	}

	.badge--out-delivery {
		color: var(--status-out-delivery-fg);
		background: var(--status-out-delivery-bg);
	}

	.badge--delivered {
		color: var(--status-delivered-fg);
		background: var(--status-delivered-bg);
	}

	.badge--out-pickup {
		color: var(--status-out-pickup-fg);
		background: var(--status-out-pickup-bg);
	}

	.badge--completed {
		color: var(--status-completed-fg);
		background: var(--status-completed-bg);
	}

	.badge--cancelled {
		color: var(--status-cancelled-fg);
		background: var(--status-cancelled-bg);
	}

	@media (width < 700px) {
		.proto {
			padding: 12px 12px 96px;
		}

		.state-grid {
			grid-template-columns: 100px repeat(7, minmax(110px, 1fr));
			overflow-x: auto;
		}
	}
</style>
