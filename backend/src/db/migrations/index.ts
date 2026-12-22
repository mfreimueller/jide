import { MIGRATION_0001_TEACHERS_AND_AUTH } from './0001_teachers_and_auth.js';
import { MIGRATION_0002_COURSES_AND_STUDENTS } from './0002_courses_and_students.js';
import { MIGRATION_0003_EXERCISES } from './0003_exercises.js';
import { MIGRATION_0004_HANDINS } from './0004_handins.js';
import { MIGRATION_0005_STUDENT_ARCHIVE } from './0005_student_archive.js';
import { MIGRATION_0006_EXERCISE_GROUPS } from './0006_exercise_groups.js';
import { MIGRATION_0007_UNLOCKED_AT } from './0007_unlocked_at.js';
import { MIGRATION_0008_DIFFICULTY } from './0008_difficulty.js';
import { MIGRATION_0009_API_KEYS } from './0009_api_keys.js';
import { MIGRATION_0010_GRADES } from './0010_grades.js';
import { MIGRATION_0011_MATRIX_VISIBILITY } from './0011_matrix_visibility.js';
import { MIGRATION_0012_PRACTICE_HOSTS } from './0012_practice_hosts.js';
import { MIGRATION_0013_KIND } from './0013_kind.js';
import { MIGRATION_0014_TEACHER_IDENTITIES } from './0014_teacher_identities.js';
import { MIGRATION_0015_AUDIT_LOG } from './0015_audit_log.js';
import { MIGRATION_0016_HANDIN_SEEN } from './0016_handin_seen.js';
import { MIGRATION_0017_EXERCISE_SOURCE } from './0017_exercise_source.js';
import { MIGRATION_0018_PREVIEW_LINKS } from './0018_preview_links.js';
import { MIGRATION_0019_GRADE_SOURCE } from './0019_grade_source.js';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  MIGRATION_0001_TEACHERS_AND_AUTH,
  MIGRATION_0002_COURSES_AND_STUDENTS,
  MIGRATION_0003_EXERCISES,
  MIGRATION_0004_HANDINS,
  MIGRATION_0005_STUDENT_ARCHIVE,
  MIGRATION_0006_EXERCISE_GROUPS,
  MIGRATION_0007_UNLOCKED_AT,
  MIGRATION_0008_DIFFICULTY,
  MIGRATION_0009_API_KEYS,
  MIGRATION_0010_GRADES,
  MIGRATION_0011_MATRIX_VISIBILITY,
  MIGRATION_0012_PRACTICE_HOSTS,
  MIGRATION_0013_KIND,
  MIGRATION_0014_TEACHER_IDENTITIES,
  MIGRATION_0015_AUDIT_LOG,
  MIGRATION_0016_HANDIN_SEEN,
  MIGRATION_0017_EXERCISE_SOURCE,
  MIGRATION_0018_PREVIEW_LINKS,
  MIGRATION_0019_GRADE_SOURCE,
];
