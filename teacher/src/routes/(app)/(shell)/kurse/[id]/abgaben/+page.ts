import { api } from '#lib/api.js';
import { failLoad } from '#lib/errors.js';
import { groupSections, summarize } from '#lib/submissions.js';
import type { CourseExercise, ExerciseGroup, Matrix } from '#lib/types.js';

export async function load({ params }) {
	try {
		const [matrix, list] = await Promise.all([
			api<Matrix>(`/teacher/courses/${params.id}/handins`),
			api<{ exercises: CourseExercise[]; groups: ExerciseGroup[] }>(`/teacher/courses/${params.id}/exercises`)
		]);
		return { sections: groupSections(summarize(matrix), list.exercises, list.groups), hasGroups: list.groups.length > 0 };
	} catch (err) {
		failLoad(err);
	}
}
