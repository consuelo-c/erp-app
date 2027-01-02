export function matchesStatus(
	isActive: boolean,
	status: 'activos' | 'inactivos' | 'retirados' | 'todos'
): boolean {
	return 'todos' === status || isActive === ('activos' === status);
}
