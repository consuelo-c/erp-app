/* eslint-disable id-length -- PROTOTYPE (#1097): the variants are keyed by letter */
export const VARIANTS = {
	A: 'Botón tipo campo, tarjeta flotante',
	B: 'Botón con borde, pantalla completa',
	C: 'Botón amarillo, hoja con búsqueda abajo',
	D: 'ELEGIDA: botón de B en ambos, popup con margen'
} as const;

export type Variant = keyof typeof VARIANTS;

export const prototype = $state<{ variant: Variant; fakeKeyboard: boolean }>({
	variant: 'D',
	fakeKeyboard: false
});
