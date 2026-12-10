import { error } from '@sveltejs/kit';
import { api } from '#lib/api.js';
import { failLoad } from '#lib/errors.js';
import type { Matrix } from '#lib/types.js';

export async function load({ params }) {
	let matrix: Matrix;
	try {
		matrix = await api<Matrix>(`/teacher/courses/${params.id}/handins`);
	} catch (err) {
		failLoad(err);
	}
	// The response only has unlocked exercises: anything else is "not found".
	if (!matrix.exercises.some((e) => e.id === params.exerciseId)) error(404, 'Not found');
	return { matrix, exerciseId: params.exerciseId };
}
