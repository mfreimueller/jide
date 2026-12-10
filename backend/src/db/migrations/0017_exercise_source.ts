import type { Migration } from './index.js';

export const MIGRATION_0017_EXERCISE_SOURCE: Migration = {
  version: 17,
  name: 'exercise_source',
  statements: [
    // Teacher-only Musterlösung: JSON { files: [{ path, content }] } with the //@solution markers; NULL = none.
    // The package (students, /api/v1, export) never contains it.
    `ALTER TABLE exercises ADD COLUMN source MEDIUMTEXT NULL`,
  ],
};
