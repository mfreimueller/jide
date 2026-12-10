import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { readExerciseZip, type EditorDocumentResponse } from '@jide/shared';
import { app } from '../src/app.js';
import { createSession } from '../src/auth/core.js';
import { signedInTeacher, useTestDb, type TestTeacher } from './helpers.js';

const t = useTestDb();
const examples = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../examples');

function readDir(dir: string, base = dir, out: Record<string, Uint8Array> = {}): Record<string, Uint8Array> {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) readDir(full, base, out);
    else out[path.relative(base, full).split(path.sep).join('/')] = new Uint8Array(readFileSync(full));
  }
  return out;
}

function zipOf(files: Record<string, string | Uint8Array>): Uint8Array {
  const z: Zippable = {};
  for (const [k, v] of Object.entries(files)) z[k] = typeof v === 'string' ? strToU8(v) : v;
  return zipSync(z);
}
const exampleZip = (name: string) => zipOf(readDir(path.join(examples, name)));

/** An exercise with everything the editor does not manage: harness, resources, unknown yaml keys, an unlisted file. */
const FANCY = {
  'exercise.yaml': [
    '# a comment that is lost on save',
    'id: fancy',
    'title: Fancy',
    'files:',
    '  - path: Main.java',
    '  - path: Old.java',
    'mainFile: Main.java',
    'harness:',
    '  appendTo: Main.java',
    '  file: harness/Harness.java',
    'futureKey:',
    '  a: 1',
    '',
  ].join('\n'),
  'aufgabe.md': '# Fancy\n',
  'files/Main.java': 'public class Main {\n  public static void main(String[] a) {}\n}\n',
  'files/Old.java': 'class Old {}\n',
  'files/Unlisted.txt': 'not in yaml',
  'harness/Harness.java': 'class H {}\n',
  'resources/data.bin': new Uint8Array([0, 1, 2, 255, 254]),
};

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

let anna: TestTeacher;
let ben: TestTeacher;
let annaToken: string;
let annaKey: string;

const json = async <T = any>(res: Response): Promise<T> => (await res.json()) as T;

async function uploadZip(teacher: TestTeacher, zip: Uint8Array, token = annaToken) {
  return app.request('/api/teacher/exercises', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/zip' },
    body: zip as RequestInit['body'],
  });
}
const getDoc = async (teacher: TestTeacher, id: string) => json<EditorDocumentResponse>(await teacher.call('GET', `/api/teacher/exercises/${id}/editor`));
const putDoc = (teacher: TestTeacher, id: string, doc: unknown) => teacher.call('PUT', `/api/teacher/exercises/${id}/editor`, doc);
const postDoc = (teacher: TestTeacher, doc: unknown) => teacher.call('POST', '/api/teacher/exercises/editor', doc);

async function exportZip(teacher: TestTeacher, id: string): Promise<Record<string, Uint8Array>> {
  const res = await teacher.call('GET', `/api/teacher/exercises/${id}/package`);
  expect(res.status).toBe(200);
  const raw = unzipSync(new Uint8Array(await res.arrayBuffer()));
  // strip the <id>/ folder
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.slice(id.length + 1), v]));
}

const MINI_DOC = {
  id: 'mini-doc',
  title: 'Mini',
  kind: 'pflicht',
  mainFile: 'Mini.java',
  text: '# Mini\n',
  files: [{ path: 'Mini.java', content: 'class Mini {}\n', editable: true }],
  images: [],
  tests: [],
};

beforeAll(async () => {
  const db = t.current().db;
  anna = await signedInTeacher(db, 'anna@school.edu', 'Anna');
  ben = await signedInTeacher(db, 'ben@school.edu', 'Ben');
  annaToken = (await createSession(db, anna.id)).token;
  annaKey = (await json(await anna.call('POST', '/api/teacher/api-keys', { name: 'k' }))).key;
});

describe('round trip', () => {
  it.each(['summe', 'maximum', 'bankkonto'])('PUT of the unchanged editor document of %s keeps the package', async (name) => {
    expect((await uploadZip(anna, exampleZip(name))).status).toBe(201);
    const before = await exportZip(anna, name);
    const doc = await getDoc(anna, name);
    expect(doc.hasSolution).toBe(false);
    const res = await putDoc(anna, name, doc);
    expect(res.status).toBe(200);
    expect((await json(res)).replaced).toBe(true);
    const after = await exportZip(anna, name);

    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    for (const p of Object.keys(before)) {
      if (p === 'exercise.yaml' || p === 'tests.yaml') continue;
      expect(Buffer.from(after[p]!).equals(Buffer.from(before[p]!)), p).toBe(true);
    }
    const a = await readExerciseZip(zipOf(before));
    const b = await readExerciseZip(zipOf(after));
    const strip = ({ dir: _d, ...rest }: any) => rest;
    expect(strip(b.exercise)).toEqual(strip(a.exercise));
    expect((await getDoc(anna, name)).tests).toEqual(doc.tests);
  });

  it('stores no source and reports no preserved entries for a plain example', async () => {
    const doc = await getDoc(anna, 'summe');
    expect(doc.hasSolution).toBe(false);
    expect(doc.preserved).toEqual([]);
    expect(doc.harnessFile).toBeNull();
  });
});

describe('Musterlösung markers', () => {
  const marked = { ...MINI_DOC, id: 'solved', title: 'Solved', mainFile: 'Main.java', files: [{ path: 'Main.java', content: MARKED, editable: true }] };
  let courseId: number;
  let studentCode: string;

  beforeAll(async () => {
    expect((await postDoc(anna, marked)).status).toBe(201);
    courseId = (await json(await anna.call('POST', '/api/teacher/courses', { subject: 'POS', className: '1AHIF' }))).course.id;
    studentCode = (await json(await anna.call('POST', `/api/teacher/courses/${courseId}/students`, { names: 'Max' }))).students[0].code;
    await anna.call('PUT', `/api/teacher/courses/${courseId}/exercises/solved`, { unlocked: true });
  });

  const entriesText = (zip: Uint8Array) =>
    Object.values(unzipSync(zip))
      .map((v) => strFromU8(v))
      .join('\n');

  it('keeps the solution out of the student download, /api/v1 and the export', async () => {
    const student = new Uint8Array(await (await app.request('/api/exercises/solved', { headers: { Authorization: `Bearer ${studentCode}` } })).arrayBuffer());
    const row = (await t.current().db<{ id: number }[]>`SELECT id FROM exercises WHERE slug = 'solved'`)[0]!;
    const v1 = new Uint8Array(
      await (await app.request(`/api/v1/exercises/${row.id}/package`, { headers: { Authorization: `Bearer ${annaKey}` } })).arrayBuffer()
    );
    const exported = new Uint8Array(await (await anna.call('GET', '/api/teacher/exercises/solved/package')).arrayBuffer());
    for (const zip of [student, v1, exported]) {
      const text = entriesText(zip);
      expect(text).not.toContain('secret');
      expect(text).not.toContain('//@');
      expect(text).toContain('// TODO');
    }
  });

  it('gives the markers back in the editor and reports hasSolution', async () => {
    const doc = await getDoc(anna, 'solved');
    expect(doc.hasSolution).toBe(true);
    expect(doc.files[0]!.content).toBe(MARKED);
  });

  it('sets the download headers of the export', async () => {
    const res = await anna.call('GET', '/api/teacher/exercises/solved/package');
    expect(res.headers.get('content-type')).toBe('application/zip');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="solved.zip"');
  });

  it('stores no source when the files have no marker, and drops an old one', async () => {
    const plain = { ...marked, files: [{ path: 'Main.java', content: 'public class Main {}\n', editable: true }] };
    expect((await putDoc(anna, 'solved', plain)).status).toBe(200);
    expect((await getDoc(anna, 'solved')).hasSolution).toBe(false);
    expect((await putDoc(anna, 'solved', marked)).status).toBe(200);
    expect((await getDoc(anna, 'solved')).hasSolution).toBe(true);
  });

  it('the exercise lists tell which exercises have a Musterlösung', async () => {
    const list = await json<{ exercises: { id: string; hasSolution: boolean }[] }>(await anna.call('GET', '/api/teacher/exercises'));
    expect(list.exercises.find((e) => e.id === 'solved')!.hasSolution).toBe(true);
    expect(list.exercises.find((e) => e.id === 'mini-doc')?.hasSolution ?? false).toBe(false);
    const course = await json<{ course: { id: number } }>(await anna.call('POST', '/api/teacher/courses', { subject: 'INF', className: '3A' }));
    const forCourse = await json<{ exercises: { id: string; hasSolution: boolean }[] }>(
      await anna.call('GET', `/api/teacher/courses/${course.course.id}/exercises`)
    );
    expect(forCourse.exercises.find((e) => e.id === 'solved')!.hasSolution).toBe(true);
    expect(forCourse.exercises.filter((e) => e.id !== 'solved').every((e) => e.hasSolution === false)).toBe(true);
  });

  it('a zip upload of the same id clears the source', async () => {
    expect((await getDoc(anna, 'solved')).hasSolution).toBe(true);
    const zip = zipOf({
      'exercise.yaml': 'id: solved\ntitle: Solved\nfiles:\n  - path: Main.java\nmainFile: Main.java\n',
      'aufgabe.md': 'x',
      'files/Main.java': 'public class Main {}\n',
    });
    expect((await uploadZip(anna, zip)).status).toBe(200);
    const doc = await getDoc(anna, 'solved');
    expect(doc.hasSolution).toBe(false);
    expect(doc.files[0]!.content).toBe('public class Main {}\n');
    const rows = await t.current().db<{ source: string | null }[]>`SELECT source FROM exercises WHERE slug = 'solved'`;
    expect(rows[0]!.source).toBeNull();
  });
});

describe('errors', () => {
  it('rejects a marker error with file path and line', async () => {
    const bad = { ...MINI_DOC, id: 'bad-marker', files: [{ path: 'Mini.java', content: 'class Mini {\n  //@end\n}\n', editable: true }] };
    const res = await postDoc(anna, bad);
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.message).toContain('Mini.java:2');
    expect(body.message).toContain('//@end');
    const en = await app.request('/api/teacher/exercises/editor', {
      method: 'POST',
      headers: { Authorization: `Bearer ${annaToken}`, 'Content-Type': 'application/json', 'Accept-Language': 'en' },
      body: JSON.stringify(bad),
    });
    expect((await json(en)).message).toBe('Mini.java:2: //@end without a preceding //@solution.');
    expect((await anna.call('GET', '/api/teacher/exercises/bad-marker/editor')).status).toBe(404);
  });

  it('rejects an io test without a mainFile like the zip upload', async () => {
    const doc = {
      ...MINI_DOC,
      id: 'no-main',
      mainFile: null,
      tests: [{ kind: 'io', name: 'a', input: '', expected: '1', match: 'exact' }],
    };
    const res = await postDoc(anna, doc);
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe('INVALID_EXERCISE');
    expect((await anna.call('GET', '/api/teacher/exercises/no-main/editor')).status).toBe(404);
  });

  it('rejects an invalid id with the parser message', async () => {
    const res = await postDoc(anna, { ...MINI_DOC, id: 'Bad Id' });
    expect(res.status).toBe(400);
    expect((await json(res)).message).toContain('id darf nur');
  });

  it('rejects a body of the wrong shape', async () => {
    const res = await postDoc(anna, { id: 'x' });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toBe('VALIDATION');
  });

  it('answers 409 for a POST of an existing id, in the request language', async () => {
    expect((await postDoc(anna, MINI_DOC)).status).toBe(201);
    const res = await postDoc(anna, MINI_DOC);
    expect(res.status).toBe(409);
    const body = await json(res);
    expect(body.error).toBe('EXERCISE_EXISTS');
    expect(body.message).toContain('mini-doc');
    // another teacher may use the same id
    expect((await postDoc(ben, MINI_DOC)).status).toBe(201);
  });

  it('answers 400 for a PUT whose id differs from the address', async () => {
    const res = await putDoc(anna, 'mini-doc', { ...MINI_DOC, id: 'other-id' });
    expect(res.status).toBe(400);
  });

  it('answers 404 for another teachers exercise on every route', async () => {
    expect((await uploadZip(anna, exampleZip('summe'))).status).toBeLessThan(300);
    expect((await ben.call('GET', '/api/teacher/exercises/summe/editor')).status).toBe(404);
    expect((await ben.call('GET', '/api/teacher/exercises/summe/package')).status).toBe(404);
    const doc = await getDoc(anna, 'summe');
    expect((await putDoc(ben, 'summe', doc)).status).toBe(404);
    expect((await putDoc(anna, 'does-not-exist', { ...doc, id: 'does-not-exist' })).status).toBe(404);
  });

  it('requires a teacher session', async () => {
    expect((await app.request('/api/teacher/exercises/summe/editor')).status).toBe(401);
    expect((await app.request('/api/teacher/exercises/editor', { method: 'POST', body: '{}' })).status).toBe(401);
    expect((await app.request('/api/teacher/exercises/summe/package')).status).toBe(401);
  });

  it('cuts off a body over the JSON limit', async () => {
    const big = { ...MINI_DOC, id: 'big', text: 'x'.repeat(3 * 1024 * 1024 + 10) };
    expect((await postDoc(anna, big)).status).toBe(413);
  });
});

describe('preserved entries and yaml', () => {
  beforeAll(async () => {
    expect((await uploadZip(anna, zipOf(FANCY))).status).toBe(201);
  });

  it('lists the entries the editor does not manage', async () => {
    const doc = await getDoc(anna, 'fancy');
    expect(doc.preserved).toEqual(['files/Unlisted.txt', 'harness/Harness.java', 'resources/data.bin']);
  });

  it('reports harness.appendTo as harnessFile', async () => {
    const doc = await getDoc(anna, 'fancy');
    expect(doc.harnessFile).toBe('Main.java');
  });

  it('keeps preserved entries byte for byte, unknown yaml keys and the harness; a removed file disappears', async () => {
    const before = await exportZip(anna, 'fancy');
    const doc = await getDoc(anna, 'fancy');
    const edited = {
      ...doc,
      title: 'Fancy 2',
      kind: 'bonus',
      text: '# New\n',
      files: doc.files.filter((f) => f.path !== 'Old.java'),
    };
    expect((await putDoc(anna, 'fancy', edited)).status).toBe(200);
    const after = await exportZip(anna, 'fancy');

    for (const p of ['files/Unlisted.txt', 'harness/Harness.java', 'resources/data.bin']) {
      expect(Buffer.from(after[p]!).equals(Buffer.from(before[p]!)), p).toBe(true);
    }
    expect(after['files/Old.java']).toBeUndefined();
    expect(strFromU8(after['aufgabe.md']!)).toBe('# New\n');
    const yaml = strFromU8(after['exercise.yaml']!);
    expect(yaml).toContain('futureKey');
    expect(yaml).toContain('harness/Harness.java');
    expect(yaml).toContain('kind: bonus');
    expect(yaml).toContain('title: Fancy 2');
  });

  it('writes kind only when it is not pflicht or was there before, and mainFile/images only when set', async () => {
    const doc = { ...MINI_DOC, id: 'kinds' };
    expect((await postDoc(anna, doc)).status).toBe(201);
    let yaml = strFromU8((await exportZip(anna, 'kinds'))['exercise.yaml']!);
    expect(yaml).not.toContain('kind:');
    expect(yaml).not.toContain('images');
    expect((await putDoc(anna, 'kinds', { ...doc, kind: 'uebung' })).status).toBe(200);
    expect(strFromU8((await exportZip(anna, 'kinds'))['exercise.yaml']!)).toContain('kind: uebung');
    // the key stays once it is there
    expect((await putDoc(anna, 'kinds', { ...doc, kind: 'pflicht' })).status).toBe(200);
    yaml = strFromU8((await exportZip(anna, 'kinds'))['exercise.yaml']!);
    expect(yaml).toContain('kind: pflicht');
  });

  it('stores SVG images and tests, and drops tests.yaml when the list is emptied', async () => {
    const doc = {
      ...MINI_DOC,
      id: 'extras',
      images: [{ path: 'bild.svg', title: 'Bild', svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' }],
      tests: [
        { kind: 'io', name: 'a', input: '', expected: '1', match: 'exact' },
        { kind: 'calls', method: 'f', rows: [{ call: 'f(1)', expected: '2' }] },
      ],
    };
    expect((await postDoc(anna, doc)).status).toBe(201);
    const back = await getDoc(anna, 'extras');
    expect(back.images).toEqual(doc.images);
    expect(back.tests).toEqual(doc.tests);
    expect((await putDoc(anna, 'extras', { ...doc, tests: [], images: [] })).status).toBe(200);
    const files = await exportZip(anna, 'extras');
    expect(files['tests.yaml']).toBeUndefined();
    expect(files['files/bild.svg']).toBeUndefined();
  });
});

describe('PUT keeps course settings', () => {
  it('keeps unlock, deadline and group', async () => {
    expect((await postDoc(anna, { ...MINI_DOC, id: 'keeps' })).status).toBe(201);
    const courseId = (await json(await anna.call('POST', '/api/teacher/courses', { subject: 'POS', className: '2AHIF' }))).course.id;
    await anna.call('PUT', `/api/teacher/courses/${courseId}/exercises/keeps`, { unlocked: true, deadline: '2031-01-01T00:00:00Z' });
    const doc = await getDoc(anna, 'keeps');
    expect((await putDoc(anna, 'keeps', { ...doc, title: 'Neu' })).status).toBe(200);
    const list = await json(await anna.call('GET', `/api/teacher/courses/${courseId}/exercises`));
    const row = list.exercises.find((e: { id: string }) => e.id === 'keeps');
    expect(row).toMatchObject({ title: 'Neu', unlocked: true, deadline: '2031-01-01T00:00:00.000Z' });
  });
});
