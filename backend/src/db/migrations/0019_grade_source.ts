import type { Migration } from './index.js';

export const MIGRATION_0019_GRADE_SOURCE: Migration = {
  version: 19,
  name: 'grade_source',
  statements: [
    // M22: where the grade was saved: 'api' = grading API (Gradeflow), 'web' = teacher web. Existing grades came from the API.
    `ALTER TABLE grades ADD COLUMN source ENUM('api','web') NOT NULL DEFAULT 'api' AFTER comment`,
  ],
};
