/* eslint-disable max-lines-per-function, max-params, id-length, svelte/prefer-svelte-reactivity -- PROTOTYPE */
// PROTOTYPE for #1204, throwaway: in-memory counts, no persistence, no server.
import type { Category } from '#lib/server/services/products.ts';

export type Status = 'APPROVED' | 'REJECTED' | 'PENDING';

export interface Count {
	id: number;
	productId: number;
	quantity: number;
	note: string;
	by: string;
	at: Date;
	status: Status;
	rejectNote: string;
	snapshot: { stock: number; onRent: number; lost: number; broken: number; repairable: number };
}

export interface SheetProduct {
	id: number;
	name: string;
	category: Category;
	stock: number;
}

export interface Facts {
	onRent: number;
	lost: number;
	broken: number;
	repairable: number;
}

export const USERS = {
	worker: { name: 'Wilson', reviewer: false },
	manager: { name: 'Consuelo', reviewer: true }
} as const;

export type Role = keyof typeof USERS;

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function day(at: Date): string {
	return `${String(at.getDate()).padStart(2, '0')} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

export function shortDay(at: Date): string {
	return `${at.getDate()} ${MONTHS[at.getMonth()]}`;
}

export const STATUS_LABELS: Record<Status, string> = {
	APPROVED: 'Aprobado',
	REJECTED: 'Rechazado',
	PENDING: 'Pendiente'
};

let nextId = 1;

function daysAgo(days: number): Date {
	return new Date(Date.UTC(2026, 11, 22 - days, 15));
}

function seed(products: SheetProduct[]): Count[] {
	const counts: Count[] = [];
	const add = (
		product: SheetProduct,
		offset: number,
		ago: number,
		by: string,
		status: Status,
		note = '',
		rejectNote = ''
	) =>
		counts.push({
			id: nextId++,
			productId: product.id,
			quantity: Math.max(0, product.stock + offset),
			note,
			by,
			at: daysAgo(ago),
			status,
			rejectNote,
			snapshot: { stock: product.stock, onRent: 6, lost: 0, broken: 0, repairable: 0 }
		});
	products.forEach((product, index) => {
		if (0 === index % 4) {
			return;
		}
		add(product, 0 === index % 3 ? 4 : 0, 40 + index, 'Marlon', 'APPROVED');
		if (0 === index % 3) {
			add(
				product,
				0,
				10 + (index % 9),
				'Wilson',
				'APPROVED',
				1 === index % 2 ? 'Un mantel tiene manchas' : ''
			);
		}
		if (2 === index % 5) {
			add(
				product,
				-2,
				1,
				1 === index % 2 ? 'Wilson' : 'Marlon',
				'PENDING',
				'Faltan 2 en la bodega de abajo'
			);
		}
		if (3 === index % 7) {
			add(product, 12, 3, 'Marlon', 'REJECTED', '', 'Contaste las de la otra bodega');
		}
	});
	return counts;
}

export function createSheet(products: SheetProduct[]) {
	const state = $state({ products, counts: seed(products), role: 'worker' as Role });

	const forProduct = (id: number) =>
		state.counts.filter((count) => count.productId === id).toSorted((a, b) => +b.at - +a.at);

	return {
		get products() {
			return state.products;
		},
		get role() {
			return state.role;
		},
		set role(role: Role) {
			state.role = role;
		},
		get user() {
			return USERS[state.role];
		},
		history(id: number): Count[] {
			return forProduct(id).slice(0, 5);
		},
		approved(id: number): Count | undefined {
			return forProduct(id).find((count) => 'APPROVED' === count.status);
		},
		pending(id: number): Count | undefined {
			return forProduct(id).find((count) => 'PENDING' === count.status);
		},
		rejected(id: number): boolean {
			return 'REJECTED' === forProduct(id)[0]?.status;
		},
		facts(product: SheetProduct): Facts {
			const seedValue = product.id % 6;
			return {
				onRent: seedValue * 5,
				lost: 1 === seedValue ? 2 : 0,
				broken: 2 === seedValue ? 1 : 0,
				repairable: 3 <= seedValue ? seedValue - 2 : 0
			};
		},
		/** What tapping a product opens for the current user. */
		opens(id: number): 'count' | 'edit' | 'review' | 'none' {
			const pending = this.pending(id);
			if (!pending) {
				return 'count';
			}
			if (this.user.reviewer) {
				return 'review';
			}
			return pending.by === this.user.name ? 'edit' : 'none';
		},
		send(product: SheetProduct, quantity: number, note: string) {
			const facts = this.facts(product);
			const snapshot = { stock: product.stock, ...facts };
			const pending = this.pending(product.id);
			if (pending) {
				Object.assign(pending, { quantity, note, at: new Date(), snapshot });
				return;
			}
			state.counts.push({
				id: nextId++,
				productId: product.id,
				quantity,
				note,
				by: this.user.name,
				at: new Date(),
				status: 'PENDING',
				rejectNote: '',
				snapshot
			});
		},
		approve(product: SheetProduct) {
			const pending = this.pending(product.id);
			if (pending) {
				pending.status = 'APPROVED';
				product.stock = pending.quantity;
			}
		},
		reject(product: SheetProduct, rejectNote: string) {
			const pending = this.pending(product.id);
			if (pending) {
				pending.status = 'REJECTED';
				pending.rejectNote = rejectNote;
			}
		}
	};
}

export type Sheet = ReturnType<typeof createSheet>;
