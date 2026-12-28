import { expect, test } from 'vitest';
import {
	formatListCount,
	formatQuantity,
	formatHours,
	formatIdNumber,
	formatPesos,
	formatPesosInput,
	formatPesosInputAt,
	formatPesosInWords,
	formatReceiptNumber,
	formatSignedPesos,
	matchesEveryWord
} from './format';

test('pesos and ID numbers get a dot every three digits', () => {
	expect(formatPesos(1423500)).toBe('$1.423.500');
	expect(formatPesos(1500)).toBe('$1.500');
	expect(formatIdNumber('1036452118')).toBe('1.036.452.118');
	expect(formatIdNumber('AB123456')).toBe('AB123456');
	expect(formatIdNumber('811022351-7')).toBe('811.022.351-7');
});

test('worked minutes read as hours with one decimal', () => {
	expect(formatHours(486)).toBe('8,1 h');
	expect(formatHours(0)).toBe('0,0 h');
});

test('payroll quantities keep up to two decimals, with a comma and no trailing zeros', () => {
	expect(formatQuantity(7.25)).toBe('7,25');
	expect(formatQuantity(7.5)).toBe('7,5');
	expect(formatQuantity(6)).toBe('6');
	expect(formatQuantity(7.254)).toBe('7,25');
});

test('receipt numbers print with four digits and grow past them', () => {
	expect(formatReceiptNumber(89)).toBe('0089');
	expect(formatReceiptNumber(12345)).toBe('12345');
});

test('a movement shows its sign: plus in, a minus sign out', () => {
	expect(formatSignedPesos(680000)).toBe('+$680.000');
	expect(formatSignedPesos(-222000)).toBe('−$222.000');
});

test.each([
	[100, 'Cien pesos m/cte'],
	[101, 'Ciento un pesos m/cte'],
	[21000, 'Veintiún mil pesos m/cte'],
	[48500, 'Cuarenta y ocho mil quinientos pesos m/cte'],
	[100000, 'Cien mil pesos m/cte'],
	[1000000, 'Un millón de pesos m/cte'],
	[2000000, 'Dos millones de pesos m/cte'],
	[1750905, 'Un millón setecientos cincuenta mil novecientos cinco pesos m/cte'],
	[
		9999999,
		'Nueve millones novecientos noventa y nueve mil novecientos noventa y nueve pesos m/cte'
	],
	[-417954, 'Cuatrocientos diecisiete mil novecientos cincuenta y cuatro pesos m/cte']
])('%i pesos read «%s»', (pesos, words) => {
	expect(formatPesosInWords(pesos)).toBe(words);
});

test('a search matches when every typed word is in the text, in any order, accents and case off', () => {
	expect(matchesEveryWord('Silla Tiffany dorada', 'DORADA  silla')).toBe(true);
	expect(matchesEveryWord('Cristalería', 'cristaleria')).toBe(true);
	expect(matchesEveryWord('Silla Tiffany dorada', 'silla blanca')).toBe(false);
	expect(matchesEveryWord('Silla Tiffany dorada', '   ')).toBe(true);
});

test.each([
	['', ''],
	['abc', ''],
	['1', '$1'],
	['1200', '$1.200'],
	['1200000', '$1.200.000'],
	['$1.200.00', '$120.000'],
	['0012', '$12']
])('typing «%s» in a pesos input reads «%s»', (typed, shown) => {
	expect(formatPesosInput(typed)).toBe(shown);
});

test('formatting a typed amount keeps the caret after the same digit', () => {
	expect(formatPesosInputAt('$1.2345', 4)).toEqual({ text: '$12.345', caret: 3 });
	expect(formatPesosInputAt('$1.2345', 7)).toEqual({ text: '$12.345', caret: 7 });
	expect(formatPesosInputAt('', 0)).toEqual({ text: '', caret: 0 });
});

test('formatListCount names the page only when there are several', () => {
	expect(formatListCount(1, ['pedido', 'pedidos'], { page: 1, pageCount: 1 })).toBe('1 pedido');
	expect(formatListCount(1234, ['pedido', 'pedidos'], { page: 1, pageCount: 1 })).toBe(
		'1.234 pedidos'
	);
	expect(formatListCount(120, ['pedido', 'pedidos'], { page: 2, pageCount: 3 })).toBe(
		'120 pedidos · página 2 de 3'
	);
});
