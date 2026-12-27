// PROTOTYPE (#1318): which search-form layout is shown, never merged.
export const SEARCH_FORM_VARIANTS = [
	{ key: 'Hoy', name: 'today' },
	{ key: 'A', name: 'the suggestion as written' },
	{ key: 'B', name: 'action footer' },
	{ key: 'C', name: 'framed panel' },
	{ key: 'D', name: 'C, unframed, clear beside the title' }
];

export const searchFormPrototype = $state({ variant: 'D' });
