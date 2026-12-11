<!--
	PROTOTYPE, throwaway (ticket #965): the Bre-B block on the cuenta de cobro printout.
	The QR is a fake, dense 57×57 pattern (about a real Bre-B QR's density), NOT scannable.
-->
<script lang="ts">
	let {
		layout,
		hasQr,
		size
	}: { layout: 'column' | 'band' | 'corner'; hasQr: boolean; size: number } = $props();

	const LLAVE = '@consueloc';
	const SIDE = 57;

	function isFinderDark(row: number, column: number): boolean | null {
		const origins = [
			[0, 0],
			[0, SIDE - 7],
			[SIDE - 7, 0]
		];
		for (const [top, left] of origins) {
			const ring = Math.max(Math.abs(row - top - 3), Math.abs(column - left - 3));
			if (ring <= 4) {
				return 4 !== ring && 2 !== ring;
			}
		}
		return null;
	}

	function fakeQr(): string {
		let seed = 965;
		const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
		let path = '';
		for (let row = 0; row < SIDE; row++) {
			for (let column = 0; column < SIDE; column++) {
				const isDark = isFinderDark(row, column) ?? random() < 0.5;
				path += isDark ? `M${column + 4} ${row + 4}h1v1h-1z` : '';
			}
		}
		return path;
	}

	const path = fakeQr();
</script>

<div class="bre-b bre-b--{layout}">
	{#if hasQr}
		<svg
			class="bre-b__qr"
			viewBox="0 0 {SIDE + 8} {SIDE + 8}"
			width={size}
			height={size}
			shape-rendering="crispEdges"
		>
			<rect width="100%" height="100%" fill="#fff" />
			<path d={path} fill="#000" />
		</svg>
	{/if}
	<div class="bre-b__text">
		<div class="bre-b__heading">Paga con Bre-B</div>
		<div>Llave: <strong>{LLAVE}</strong></div>
		{#if 'band' === layout}
			<div class="bre-b__hint">
				{hasQr
					? 'Escanee el código desde la app de su banco, o use la llave.'
					: 'Use la llave desde la app de su banco.'}
			</div>
		{/if}
	</div>
</div>

<style>
	.bre-b {
		display: flex;
		gap: 12px;
		font-size: var(--print-base);
	}

	.bre-b__qr {
		display: block;
		flex: none;
	}

	.bre-b__heading {
		margin-bottom: 2px;
		font-size: var(--print-lg);
		font-weight: var(--weight-bold);
	}

	.bre-b__hint {
		margin-top: 4px;
		font-size: var(--print-md);
		color: var(--text-secondary);
	}

	.bre-b--column {
		flex-direction: column;
		gap: 4px;
		align-items: flex-start;
	}

	.bre-b--band {
		align-items: center;
		padding: 10px 14px;
		margin-top: 12px;
		border: var(--border-w-hair) solid var(--border-strong);
	}

	.bre-b--corner {
		flex-direction: column;
		gap: 2px;
		align-items: center;
		text-align: center;
	}

	.bre-b--corner .bre-b__heading {
		order: -1;
	}

	.bre-b--corner .bre-b__text {
		display: contents;
	}
</style>
