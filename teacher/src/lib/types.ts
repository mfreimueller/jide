// Response shapes of the teacher API (backend/README.md). Student-facing shapes live in @jide/shared.
import type { HandInFile, TestSummary } from '@jide/shared';

export type { HandInFile, TestSummary };

export interface Teacher {
	id: number;
	email: string;
	displayName: string;
}

export interface Course {
	id: number;
	subject: string;
	className: string;
	archived: boolean;
	createdAt: string;
	studentCount: number;
}

export interface Student {
	id: number;
	name: string;
	/** Formatted XXXX-XXXX */
	code: string;
	/** null = never signed in */
	lastActivityAt: string | null;
	handInCount: number;
	unlockedExerciseCount: number;
}

export interface ApiKey {
	id: number;
	name: string;
	/** Start of the key, e.g. `jide_k7Q2`. The full key is shown once, on creation. */
	prefix: string;
	createdAt: string;
	/** null = never used */
	lastUsedAt: string | null;
}

export interface Exercise {
	id: string;
	title: string;
	version: string;
	uploadedAt: string;
	size: number;
	/** The exercise has a Musterlösung in the editor (a ZIP upload with the same id clears it). */
	hasSolution: boolean;
}

export type GradeSymbol = 'PLUS' | 'PLUS_WELLE' | 'WELLE' | 'MINUS_WELLE' | 'MINUS';
export type ExerciseKind = 'pflicht' | 'uebung' | 'bonus';

export interface CourseExercise extends Exercise {
	unlocked: boolean;
	/** ISO instant (UTC) or null */
	deadline: string | null;
	/** Group of this course or null */
	groupId: number | null;
	/** Students of the course whose hand-in of this exercise is graded. */
	gradedCount: number;
}

export interface ExerciseGroup {
	id: number;
	name: string;
}

export interface MatrixCell {
	handinId: number;
	submittedAt: string;
	late: boolean;
	testSummary: TestSummary | null;
	count: number;
	grade: { symbol: GradeSymbol; gradedAt: string } | null;
	/** True until the teacher opens this (latest) hand-in. */
	isNew: boolean;
}

export interface MatrixExercise {
	id: string;
	title: string;
	deadline: string | null;
	gradedCount: number;
	kind: ExerciseKind;
	unlockedAt: string | null;
}

export interface Matrix {
	students: { id: number; name: string }[];
	exercises: MatrixExercise[];
	/** Cells with `isNew` over the whole course. */
	newCount: number;
	rows: { studentId: number; cells: (MatrixCell | null)[] }[];
}

export interface HandInDetail {
	id: number;
	student: { id: number; name: string };
	exercise: { id: string; title: string; deadline: string | null };
	submittedAt: string;
	late: boolean;
	exerciseVersion: string;
	testSummary: TestSummary | null;
	files: HandInFile[];
	/** Newest first. */
	history: { id: number; submittedAt: string; late: boolean; graded: boolean; testSummary?: TestSummary | null }[];
	/** Grade of this very hand-in, or null (also for non-graded hand-ins of a graded exercise). */
	grade: {
		symbol: GradeSymbol;
		comment: string;
		gradedAt: string;
		lineComments: { path: string; line: number; text: string }[];
		/** `api` = Gradeflow / API key, `web` = this teacher web. */
		source: 'api' | 'web';
	} | null;
	/** True for the latest hand-in of this student and exercise (the only one that can be graded). */
	canGrade: boolean;
	previous: { studentId: number; handinId: number } | null;
	next: { studentId: number; handinId: number } | null;
}
