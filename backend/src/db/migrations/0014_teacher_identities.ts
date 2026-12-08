import type { Migration } from './index.js';

// Who a teacher is for a login provider: (provider, subject) -> teacher. The provider verifies the subject,
// the core looks the teacher up here. `subject` is compared case-sensitively (opaque ids of other providers);
// the `email` provider stores the normalised, lower-case address.
export const MIGRATION_0014_TEACHER_IDENTITIES: Migration = {
  version: 14,
  name: 'teacher_identities',
  statements: [
    `CREATE TABLE teacher_identities (
      id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      teacher_id INT UNSIGNED NOT NULL,
      provider   VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      subject    VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uq_teacher_identities_subject (provider, subject),
      KEY ix_teacher_identities_teacher (teacher_id),
      CONSTRAINT fk_teacher_identities_teacher FOREIGN KEY (teacher_id) REFERENCES teachers (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    // Every existing teacher keeps signing in by email link (subject normalised like addTeacher does).
    `INSERT INTO teacher_identities (teacher_id, provider, subject, created_at)
     SELECT id, 'email', LOWER(TRIM(email)), created_at FROM teachers`,
  ],
};
