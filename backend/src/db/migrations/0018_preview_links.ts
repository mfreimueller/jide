import type { Migration } from './index.js';

export const MIGRATION_0018_PREVIEW_LINKS: Migration = {
  version: 18,
  name: 'preview_links',
  statements: [
    // One-time links for "In J;DE testen" (M21 stage C): a snapshot of the editor state (student package + the
    // Musterlösung), fetched once by the app without a login. Only the SHA-256 hash of the 32-byte token is stored.
    // `solution` is JSON { files: [{ path, content }] } with the //@solution markers still in (removed on delivery).
    // Expired rows are deleted whenever a new link is created.
    `CREATE TABLE preview_links (
      token_hash CHAR(64) CHARACTER SET ascii NOT NULL PRIMARY KEY,
      teacher_id INT UNSIGNED NOT NULL,
      title      VARCHAR(255) NOT NULL,
      package    MEDIUMBLOB NOT NULL,
      solution   MEDIUMTEXT NOT NULL,
      created_at DATETIME NOT NULL,
      expires_at DATETIME NOT NULL,
      KEY ix_preview_links_expires (expires_at),
      KEY ix_preview_links_teacher (teacher_id),
      CONSTRAINT fk_preview_links_teacher FOREIGN KEY (teacher_id) REFERENCES teachers (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ],
};
