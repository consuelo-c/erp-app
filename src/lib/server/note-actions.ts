import { fail, type RequestEvent } from '@sveltejs/kit';
import { getDb } from './platform';
import { addNote, changeNote, type NoteSubject } from './services/notes';

type NoteEvent = Pick<RequestEvent, 'locals' | 'platform' | 'request'>;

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

export async function changeNoteAction({ locals, platform, request }: NoteEvent) {
	const { note_id, text } = Object.fromEntries(await request.formData());
	const result = await changeNote(getDb(platform), { noteId: note_id, text }, locals.user);
	return result.ok
		? { noteChanged: true }
		: fail(400, { changeNoteMessage: result.errors.text ?? result.message });
}
