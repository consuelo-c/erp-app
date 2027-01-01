import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { renderPdf } from '#lib/server/pdf.ts';
import { getDb } from '#lib/server/platform.ts';
import { getReceivableDetail } from '#lib/server/services/receivables.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) => {
	requireRole(locals.user, POLICIES.receivables);
	const receivable = await getReceivableDetail(getDb(), params.id, locals.user);
	if (!receivable?.publicToken) {
		error(404, 'Esa cuenta de cobro no existe');
	}
	const page = new URL(
		resolve('/mi-cuenta-de-cobro/[token]', { token: receivable.publicToken }),
		url.origin
	);
	let pdf: ArrayBuffer;
	try {
		pdf = await renderPdf(page.href);
	} catch {
		return Response.json(
			{
				message:
					'No se pudo crear el PDF. Intente de nuevo en unos segundos o use «Imprimir > Guardar como PDF».'
			},
			{ status: 502 }
		);
	}
	const name = `Cuenta de cobro Nº ${receivable.id}.pdf`;
	return new Response(pdf, {
		headers: {
			'content-type': 'application/pdf',
			'content-disposition': `attachment; filename="Cuenta de cobro N ${receivable.id}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`
		}
	});
};
