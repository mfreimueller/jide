import type { Migration } from './index.js';

export const MIGRATION_0016_HANDIN_SEEN: Migration = {
  version: 16,
  name: 'handin_seen',
  statements: [
    // When the teacher first opened the hand-in detail; NULL = still "neu" in the teacher web.
    `ALTER TABLE handins ADD COLUMN seen_at DATETIME NULL`,
    // Hand-ins from before this column count as seen (UTC like the other times), so nothing is "neu" after the deploy.
    `UPDATE handins SET seen_at = UTC_TIMESTAMP()`,
  ],
};
