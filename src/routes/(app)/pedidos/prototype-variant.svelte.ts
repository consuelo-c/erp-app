/* eslint-disable id-length -- PROTOTYPE (#1093): the variants are keyed by letter */
export const VARIANTS = {
	A: 'Globo oscuro, aparece al pasar el mouse',
	B: 'Tarjeta con título y cierre',
	C: 'Se despliega dentro del formulario',
	D: 'ELEGIDA: tarjeta de B, se abre como A'
} as const;

export type Variant = keyof typeof VARIANTS;

export const prototype = $state<{ variant: Variant }>({ variant: 'A' });
