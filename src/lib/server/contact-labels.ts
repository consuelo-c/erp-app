import { z } from 'zod';
import {
	BANNED,
	EMPLOYEE_FILTER,
	TRANSPORTER,
	sortByName,
	type ContactLabel
} from '#lib/contact-labels.ts';

const isSortedByName = (labels: ContactLabel[]) =>
	sortByName(labels).every((label, i) => label === labels[i]);

const hasDuplicates = (values: string[]) => new Set(values).size !== values.length;

export const contactLabelsSchema = z
	.array(z.strictObject({ key: z.string().min(1), name: z.string().trim().min(1) }))
	.refine((labels) => !hasDuplicates(labels.map(({ key }) => key)), 'Keys must be unique')
	.refine(
		(labels) => !hasDuplicates(labels.map(({ name }) => name.toLocaleLowerCase('es'))),
		'Ya existe una etiqueta con ese nombre'
	)
	.refine(isSortedByName, 'Labels must be sorted by name')
	.refine(
		(labels) => [TRANSPORTER, BANNED].every((key) => labels.some((label) => key === label.key)),
		'TRANSPORTER and BANNED are built in'
	)
	.refine((labels) => labels.every(({ key }) => EMPLOYEE_FILTER !== key), 'EMPLOYEE is taken');

export const labelKeysSchema = z
	.array(z.string().min(1))
	.refine((keys) => !hasDuplicates(keys), 'Una etiqueta no se repite');
