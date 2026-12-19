import { fail, type RequestEvent } from '@sveltejs/kit';
import { getDb } from './platform';
import { addNote, changeNote, type NoteSubject } from './services/notes';

type NoteEvent = Pick<RequestEvent, 'locals' | 'request'>;

export async function addNoteAction(
	{ locals, request }: NoteEvent,
	{ subject, id }: { subject: NoteSubject; id?: string }
) {
	const form = Object.fromEntries(await request.formData());
	const input = { subject, id: id ?? form.id, text: form.text };
	const result = await addNote(getDb(), input, locals.user);
	return result.ok
		? { noteAdded: true }
		: fail(400, { addNoteMessage: result.errors.text ?? result.message });
}

export async function changeNoteAction({ locals, request }: NoteEvent) {
	const { note_id, text } = Object.fromEntries(await request.formData());
	const result = await changeNote(getDb(), { noteId: note_id, text }, locals.user);
	return result.ok
		? { noteChanged: true }
		: fail(400, { changeNoteMessage: result.errors.text ?? result.message });
}
