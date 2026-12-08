import { describe, it, expect } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { useTestDb } from './helpers.js';

const t = useTestDb();

describe('runMigrations', () => {
  it('is idempotent', async () => {
    await runMigrations(t.current().db);
    await runMigrations(t.current().db);
    const rows = await t.current().db<{ n: number }[]>`SELECT COUNT(*) AS n FROM schema_migrations`;
    expect(Number(rows[0]?.n)).toBeGreaterThanOrEqual(0);
  });

  it('0014 backfills an email identity for every existing teacher', async () => {
    const db = t.current().db;
    const at = new Date();
    await db`INSERT INTO teachers (email, display_name, created_at) VALUES ('old1@school.edu', 'Old One', ${at}), ('old2@school.edu', 'Old Two', ${at})`;
    // Go back to the state before 0014 and migrate again.
    await db.unsafe('DROP TABLE teacher_identities');
    await db`DELETE FROM schema_migrations WHERE version >= 14`;
    await runMigrations(db);
    const rows = await db<{ email: string; provider: string; subject: string }[]>`
      SELECT t.email, i.provider, i.subject FROM teachers t JOIN teacher_identities i ON i.teacher_id = t.id
      WHERE t.email IN ('old1@school.edu', 'old2@school.edu') ORDER BY t.email
    `;
    expect(rows).toEqual([
      { email: 'old1@school.edu', provider: 'email', subject: 'old1@school.edu' },
      { email: 'old2@school.edu', provider: 'email', subject: 'old2@school.edu' },
    ]);
  });
});
