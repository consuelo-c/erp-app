export default {
	'*.{js,ts,svelte}': [
		'eslint --fix --no-warn-ignored',
		'prettier --write',
		'vitest related --run --passWithNoTests'
	],
	'*.{css,svelte}': 'stylelint --fix --allow-empty-input',
	'*.{json,jsonc,md,yml,yaml,html}': 'prettier --write'
};
