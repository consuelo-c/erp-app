import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import unicorn from 'eslint-plugin-unicorn';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	{ ignores: ['worker-configuration.d.ts', 'migrations/'] },
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		plugins: { unicorn },
		rules: {
			yoda: ['error', 'always', { onlyEquality: true }],
			curly: ['error', 'all'],
			complexity: ['error', 8],
			'max-depth': ['error', 2],
			'max-params': ['error', 3],
			'max-lines-per-function': ['error', { max: 30, skipBlankLines: true, skipComments: true }],
			'no-nested-ternary': 'error',
			'no-else-return': 'error',
			'id-length': ['error', { min: 2, exceptions: ['i', 'j', '_'] }],
			'unicorn/name-replacements': [
				'error',
				{
					allowList: {
						db: true,
						env: true,
						getDb: true,
						getEnv: true,
						params: true,
						props: true,
						Props: true,
						i: true,
						j: true
					}
				}
			],
			'@typescript-eslint/naming-convention': [
				'error',
				{ selector: 'default', format: ['camelCase'], leadingUnderscore: 'allow' },
				{ selector: 'variable', format: ['camelCase', 'UPPER_CASE'] },
				{ selector: 'function', format: ['camelCase', 'UPPER_CASE'] },
				{ selector: 'variable', modifiers: ['destructured'], format: null },
				{ selector: 'typeLike', format: ['PascalCase'] },
				{ selector: ['objectLiteralProperty', 'typeProperty', 'import'], format: null }
			]
		}
	},
	{
		files: ['src/**/*.{ts,js,svelte}'],
		ignores: ['src/lib/server/**', '**/*.server.ts', '**/*.test.{ts,js}'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: ['zod', 'zod/*'],
							message:
								'zod stays on the server: import it only under src/lib/server/, in *.server.ts files, in tests and in scripts.'
						}
					]
				}
			]
		}
	},
	{
		files: ['**/*.test.{ts,js}'],
		rules: { 'max-lines-per-function': 'off' }
	}
);
