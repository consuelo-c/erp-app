// The «Notas internas» thread's two form actions, shared by every screen that shows one. The route
// keeps its own guard and says which record the nota is on; the service checks the rest.

import { fail, type RequestEvent } from '@sveltejs/kit';
import { getDb } from './platform';
import { addNote, changeNote, type NoteSubject } from './services/notes';

type NoteEvent = Pick<RequestEvent, 'locals' | 'platform' | 'request'>;

/**
 * «Agregar nota» on `subject`: the record is `id`, the route's; without one, the form's `id` (a
 * screen showing a record its URL doesn't name, as Nómina's run).
 */
export async function addNoteAction(
	{ locals, platform, request }: NoteEvent,
	{ subject, id }: { subject: NoteSubject; id?: string }
) {
	const form = Object.fromEntries(await request.formData());
	const input = { subject, id: id ?? form.id, text: form.text };
	const result = await addNote(getDb(platform), input, locals.user);
	return result.ok
		? { noteAdded: true }
		: fail(400, { addNoteMessage: result.errors.text ?? result.message });
}

/** «Cambiar» on one of the thread's notas: the form's `note_id`. */
export async function changeNoteAction({ locals, platform, request }: NoteEvent) {
	const { note_id, text } = Object.fromEntries(await request.formData());
	const result = await changeNote(getDb(platform), { noteId: note_id, text }, locals.user);
	return result.ok
		? { noteChanged: true }
		: fail(400, { changeNoteMessage: result.errors.text ?? result.message });
}
