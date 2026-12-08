import type { Migration } from './index.js';

// Operator-only security log (read with SQL, no API). No foreign keys: rows outlive the teacher or
// student they mention. `created_at` is written from JS in UTC like the other tables.
export const MIGRATION_0015_AUDIT_LOG: Migration = {
  version: 15,
  name: 'audit_log',
  statements: [
    `CREATE TABLE audit_log (
      id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      created_at DATETIME NOT NULL,
      actor_type ENUM('teacher','student','api_key','anonymous') NOT NULL,
      actor_id   INT UNSIGNED NULL,
      event      VARCHAR(50) CHARACTER SET ascii NOT NULL,
      ip         VARCHAR(45) CHARACTER SET ascii NULL,
      detail     JSON NULL,
      KEY ix_audit_log_created (created_at),
      KEY ix_audit_log_actor (actor_type, actor_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ],
};
