import { beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { app } from '../src/app.js';
import { hashToken } from '../src/lib/hash.js';
import { maskPreviewToken } from '../src/lib/preview.js';
import { signedInTeacher, useTestDb, type TestTeacher } from './helpers.js';

const t = useTestDb();

let anna: TestTeacher;
let ben: TestTeacher;

const json = async <T = any>(res: Response): Promise<T> => (await res.json()) as T;

const MARKED = [
  'public class Main {',
  '  public static void main(String[] a) {',
  '    //@solution',
  '    int secret = 42;',
  '    System.out.println(secret);',
  '    //@starter',
  '    // TODO',
  '    //@end',
  '  }',
  '}',
  '',
].join('\n');

const DOC = {
  id: 'prev',
  title: 'Preview',
  kind: 'pflicht',
  mainFile: 'Main.java',
  text: '# Preview\n',
  files: [{ path: 'Main.java', content: MARKED, editable: true }],
  images: [],
  tests: [{ kind: 'io', name: 'a', input: '', expected: '42', match: 'exact' }],
};

const preview = (teacher: TestTeacher, body: unknown) => teacher.call('POST', '/api/teacher/exercises/preview', body);
const fetchPreview = (token: string, lang?: string) =>
  app.request(`/api/preview/${token}`, lang ? { headers: { 'Accept-Language': lang } } : undefined);
const rows = () => t.current().db<{ token_hash: string; title: string }[]>`SELECT token_hash, title FROM preview_links`;

const FANCY = zipSync({
  'exercise.yaml': strToU8(
    ['id: fancy', 'title: Fancy', 'files:', '  - path: Main.java', 'mainFile: Main.java', 'harness:', '  appendTo: Main.java', '  file: harness/Harness.java', 'futureKey:', '  a: 1', ''].join('\n')
  ),
  'aufgabe.md': strToU8('# Fancy\n'),
  'files/Main.java': strToU8('public class Main {}\n'),
  'harness/Harness.java': strToU8('class H {}\n'),
  'resources/data.bin': new Uint8Array([0, 1, 2, 255, 254]),
} satisfies Zippable);

function unpack(payload: { package: string }): Record<string, Uint8Array> {
  return unzipSync(new Uint8Array(Buffer.from(payload.package, 'base64')));
}
const text = (files: Record<string, Uint8Array>) =>
  Object.values(files)
    .map((v) => strFromU8(v))
    .join('\n');

beforeAll(async () => {
  const db = t.current().db;
  anna = await signedInTeacher(db, 'anna@school.edu', 'Anna');
  ben = await signedInTeacher(db, 'ben@school.edu', 'Ben');
});

describe('preview links', () => {
  it('delivers the package without the solution, and the solution without markers', async () => {
    const res = await preview(anna, DOC);
    expect(res.status).toBe(201);
    const { token, expiresAt } = await json(res);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes base64url
    const ttl = new Date(expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(9 * 60 * 1000);
    expect(ttl).toBeLessThanOrEqual(10 * 60 * 1000);

    const got = await fetchPreview(token);
    expect(got.status).toBe(200);
    const body = await json(got);
    expect(body.title).toBe('Preview');
    const files = unpack(body);
    const all = text(files);
    expect(all).not.toContain('secret');
    expect(all).not.toContain('//@');
    expect(strFromU8(files['prev/files/Main.java']!)).toContain('// TODO');
    expect(files['prev/tests.yaml']).toBeDefined();
    expect(body.solution).toEqual([
      {
        path: 'Main.java',
        content: 'public class Main {\n  public static void main(String[] a) {\n    int secret = 42;\n    System.out.println(secret);\n  }\n}\n',
      },
    ]);
  });

  it('is one-time: the second fetch is 410 PREVIEW_GONE in de and en', async () => {
    const { token } = await json(await preview(anna, DOC));
    expect((await fetchPreview(token)).status).toBe(200);
    const again = await fetchPreview(token);
    expect(again.status).toBe(410);
    const body = await json(again);
    expect(body.error).toBe('PREVIEW_GONE');
    expect(body.message).toContain('Vorschau');
    const en = await json(await fetchPreview(token, 'en'));
    expect(en.error).toBe('PREVIEW_GONE');
    expect(en.message).toContain('preview link');
  });

  it('answers 410 for an unknown token', async () => {
    const res = await fetchPreview('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(res.status).toBe(410);
    expect((await json(res)).error).toBe('PREVIEW_GONE');
  });

  it('answers 410 for an expired token and deletes expired rows when a new link is created', async () => {
    const db = t.current().db;
    const { token } = await json(await preview(anna, DOC));
    await db`UPDATE preview_links SET expires_at = ${new Date(Date.now() - 1000)} WHERE token_hash = ${hashToken(token)}`;
    const res = await fetchPreview(token);
    expect(res.status).toBe(410);
    expect((await json(res)).error).toBe('PREVIEW_GONE');
    expect((await rows()).filter((r) => r.token_hash === hashToken(token))).toHaveLength(0); // the read deleted it

    const stale = await json(await preview(anna, DOC));
    await db`UPDATE preview_links SET expires_at = ${new Date(Date.now() - 1000)} WHERE token_hash = ${hashToken(stale.token)}`;
    await preview(anna, DOC);
    expect((await rows()).filter((r) => r.token_hash === hashToken(stale.token))).toHaveLength(0);
  });

  it('stores only the hash of the token', async () => {
    const { token } = await json(await preview(anna, DOC));
    const db = t.current().db;
    const stored = await db<Record<string, unknown>[]>`SELECT * FROM preview_links WHERE token_hash = ${hashToken(token)}`;
    expect(stored).toHaveLength(1);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    for (const v of Object.values(stored[0]!)) {
      const s = Buffer.isBuffer(v) ? v.toString('latin1') : String(v);
      expect(s).not.toContain(token);
    }
    expect((await db<{ n: number }[]>`SELECT COUNT(*) AS n FROM preview_links WHERE token_hash = ${token}`)[0]!.n).toBe(0);
  });

  it('works for an unsaved new exercise and writes nothing to exercises', async () => {
    const before = (await t.current().db<{ n: number }[]>`SELECT COUNT(*) AS n FROM exercises`)[0]!.n;
    const res = await preview(anna, { ...DOC, id: 'never-saved' });
    expect(res.status).toBe(201);
    // the Kurzname of a stored exercise does not matter either (no conflict check)
    expect((await anna.call('POST', '/api/teacher/exercises/editor', { ...DOC, id: 'saved-once' })).status).toBe(201);
    const afterSave = (await t.current().db<{ n: number }[]>`SELECT COUNT(*) AS n FROM exercises`)[0]!.n;
    expect(Number(afterSave)).toBe(Number(before) + 1);
    expect((await preview(anna, { ...DOC, id: 'saved-once' })).status).toBe(201);
    expect(Number((await t.current().db<{ n: number }[]>`SELECT COUNT(*) AS n FROM exercises`)[0]!.n)).toBe(Number(afterSave));
    expect((await anna.call('GET', '/api/teacher/exercises/never-saved/editor')).status).toBe(404);
  });

  it('keeps harness, resources and unknown yaml keys of the stored exercise with exerciseId', async () => {
    const up = await app.request('/api/teacher/exercises', {
      method: 'POST',
      headers: { Authorization: `Bearer ${(await annaLogin()).token}`, 'Content-Type': 'application/zip' },
      body: FANCY as RequestInit['body'],
    });
    expect(up.status).toBe(201);
    const doc = { ...DOC, id: 'fancy', title: 'Fancy 2', files: [{ path: 'Main.java', content: 'public class Main {}\n', editable: true }], tests: [] };

    const { token } = await json(await preview(anna, { ...doc, exerciseId: 'fancy' }));
    const files = unpack(await json(await fetchPreview(token)));
    expect(strFromU8(files['fancy/harness/Harness.java']!)).toBe('class H {}\n');
    expect(Array.from(files['fancy/resources/data.bin']!)).toEqual([0, 1, 2, 255, 254]);
    const yaml = strFromU8(files['fancy/exercise.yaml']!);
    expect(yaml).toContain('futureKey');
    expect(yaml).toContain('harness/Harness.java');
    expect(yaml).toContain('title: Fancy 2');

    // without exerciseId they are not there
    const plain = unpack(await json(await fetchPreview((await json(await preview(anna, doc))).token)));
    expect(plain['fancy/harness/Harness.java']).toBeUndefined();
    expect(strFromU8(plain['fancy/exercise.yaml']!)).not.toContain('futureKey');
  });

  it("answers 404 for another teacher's exerciseId and for an unknown one", async () => {
    expect((await preview(ben, { ...DOC, exerciseId: 'fancy' })).status).toBe(404);
    expect((await preview(anna, { ...DOC, exerciseId: 'does-not-exist' })).status).toBe(404);
  });

  it('rejects what a save rejects, with the same codes and languages', async () => {
    const bad = { ...DOC, id: 'bad-marker', files: [{ path: 'Mini.java', content: 'class Mini {\n  //@end\n}\n', editable: true }] };
    const res = await preview(anna, bad);
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.error).toBe('INVALID_MARKERS');
    expect(body.message).toContain('Mini.java:2');
    const en = await app.request('/api/teacher/exercises/preview', {
      method: 'POST',
      headers: { Authorization: `Bearer ${(await annaLogin()).token}`, 'Content-Type': 'application/json', 'Accept-Language': 'en' },
      body: JSON.stringify(bad),
    });
    expect((await json(en)).message).toBe('Mini.java:2: //@end without a preceding //@solution.');

    const noMain = await preview(anna, { ...DOC, mainFile: null });
    expect(noMain.status).toBe(400);
    expect((await json(noMain)).error).toBe('INVALID_EXERCISE');
    expect((await json(await preview(anna, { ...DOC, id: 'Bad Id' }))).message).toContain('id darf nur');
    expect((await json(await preview(anna, { id: 'x' }))).error).toBe('VALIDATION');
  });

  it('requires a teacher session to create a link', async () => {
    expect((await app.request('/api/teacher/exercises/preview', { method: 'POST', body: '{}' })).status).toBe(401);
  });

  it('cuts off a body over the JSON limit', async () => {
    expect((await preview(anna, { ...DOC, id: 'big', text: 'x'.repeat(3 * 1024 * 1024 + 10) })).status).toBe(413);
  });

  it('needs no login to fetch and never creates a row for a failed build', async () => {
    const before = (await rows()).length;
    await preview(anna, { ...DOC, mainFile: null });
    expect((await rows()).length).toBe(before);
  });

  it('masks the token in log paths', () => {
    expect(maskPreviewToken('/api/preview/abcDEF123')).toBe('/api/preview/:token');
    expect(maskPreviewToken('/api/exercises/x')).toBe('/api/exercises/x');
  });
});

async function annaLogin() {
  const { createSession } = await import('../src/auth/core.js');
  return createSession(t.current().db, anna.id);
}
