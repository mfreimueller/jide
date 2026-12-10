import { randomBytes } from 'node:crypto';
import { splitMarkers, type EditorDocument, type PreviewCreated, type PreviewPayload } from '@jide/shared';
import type { SQLInstance } from '../db/sql.js';
import { AppError } from '../errors.js';
import { buildPackage } from './exercise_editor.js';
import { hashToken } from './hash.js';

export const PREVIEW_TTL_MS = 10 * 60 * 1000;

/** The preview link path prefix; the token must never be logged (see `maskPreviewToken`). */
export const PREVIEW_PATH = '/api/preview/';

/** `/api/preview/<token>` -> `/api/preview/:token`, for log lines. */
export function maskPreviewToken(path: string): string {
  return path.startsWith(PREVIEW_PATH) ? `${PREVIEW_PATH}:token` : path;
}

interface SourceJson {
  files: { path: string; content: string }[];
}

/**
 * Stores a snapshot of the editor state for one fetch by the app. The package is built exactly like on save
 * (`buildPackage`, `old` = the stored zip of the exercise the draft belongs to, or null); nothing is written to
 * `exercises`. Expired links are deleted first.
 */
export async function createPreviewLink(
  db: SQLInstance,
  teacherId: number,
  doc: EditorDocument,
  old: Uint8Array | null,
  now: Date = new Date()
): Promise<PreviewCreated> {
  const { pkg } = await buildPackage(doc, old);
  // The files with their markers (also when there is none): the Musterlösung is cut out when the link is fetched.
  const solution = JSON.stringify({ files: doc.files.map((f) => ({ path: f.path, content: f.content })) } satisfies SourceJson);
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + PREVIEW_TTL_MS);
  await db`DELETE FROM preview_links WHERE expires_at <= ${now}`;
  await db`
    INSERT INTO preview_links (token_hash, teacher_id, title, package, solution, created_at, expires_at)
    VALUES (${hashToken(token)}, ${teacherId}, ${pkg.title}, ${Buffer.from(pkg.zip)}, ${solution}, ${now}, ${expiresAt})
  `;
  return { token, expiresAt: expiresAt.toISOString() };
}

const gone = () => new AppError(410, 'PREVIEW_GONE', 'err.previewGone');

/** Takes the snapshot for a token: the row is deleted by the same statement that reads it, so it is delivered once. */
export async function takePreview(db: SQLInstance, token: string, now: Date = new Date()): Promise<PreviewPayload> {
  const rows = await db<{ title: string; pkg: Buffer; solution: string; expiresAt: Date }[]>`
    DELETE FROM preview_links WHERE token_hash = ${hashToken(token)}
    RETURNING title, package AS pkg, solution, expires_at AS expiresAt
  `;
  const row = rows[0];
  if (!row || row.expiresAt.getTime() <= now.getTime()) throw gone();
  const data = JSON.parse(row.solution) as SourceJson;
  return {
    title: row.title,
    package: Buffer.from(row.pkg).toString('base64'),
    solution: data.files.map((f) => ({ path: f.path, content: splitMarkers(f.content).solution })),
  };
}
