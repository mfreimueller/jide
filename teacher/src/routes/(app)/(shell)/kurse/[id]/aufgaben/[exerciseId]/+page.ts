import { api } from '#lib/api.js';
import { docFromResponse } from '#lib/editor_doc.js';
import { failLoad } from '#lib/errors.js';
import type { Exercise } from '#lib/types.js';
import type { EditorDocumentResponse } from '@jide/shared';

export async function load({ params }) {
	const id = encodeURIComponent(params.exerciseId);
	try {
		const [doc, exercise, usage] = await Promise.all([
			api<EditorDocumentResponse>(`/teacher/exercises/${id}/editor`),
			api<{ exercise: Exercise }>(`/teacher/exercises/${id}`),
			api<{ courses: { id: number; subject: string; className: string }[]; handInCount: number }>(`/teacher/exercises/${id}/usage`)
		]);
		return { exerciseId: params.exerciseId, doc: docFromResponse(doc), harnessFile: doc.harnessFile, savedAt: exercise.exercise.uploadedAt, usage };
	} catch (err) {
		failLoad(err);
	}
}
