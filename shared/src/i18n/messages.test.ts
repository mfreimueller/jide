import { describe, expect, it } from 'vitest';
import { ExamConfigError, ExerciseError } from '../errors.js';
import { parseExamConfig } from '../exam.js';
import { parseExerciseConfig } from '../exercise.js';
import { parseTestsConfig } from '../tests.js';
import { de, en, ref, translateMessage, translateRef } from './messages.js';

function thrown(fn: () => unknown): ExerciseError | ExamConfigError {
  try {
    fn();
  } catch (e) {
    if (e instanceof ExerciseError || e instanceof ExamConfigError) return e;
    throw e;
  }
  throw new Error('did not throw');
}

describe('ExerciseError / ExamConfigError', () => {
  it('keeps the German text as .message and exposes key + params', () => {
    const e = thrown(() => parseExerciseConfig('id: A\ntitle: x\nfiles: []\n', 'demo'));
    expect(e.message).toBe('Aufgabe "demo": exercise.yaml ist ungültig: id darf nur Kleinbuchstaben, Ziffern und Bindestriche enthalten (id).');
    expect(e.key).toBe('exercise.scoped');
    expect(e.params).toMatchObject({ name: 'demo' });
  });

  it('translates nested references into English', () => {
    const e = thrown(() => parseExerciseConfig('id: A\ntitle: x\nfiles: []\n', 'demo'));
    expect(e.translate('en')).toBe('Exercise "demo": exercise.yaml is invalid: id may only contain lowercase letters, digits and hyphens (id).');
    expect(e.translate('de')).toBe(e.message);
  });

  it('translates path problems, unknown keys and tests.yaml messages', () => {
    const yaml = 'id: a\ntitle: t\nmainFile: Main.java\nfiles:\n  - path: ../Main.java\n';
    expect(thrown(() => parseExerciseConfig(yaml, 'a')).translate('en')).toBe(
      'Exercise "a": File path "../Main.java" must not contain "..".',
    );
    const unknown = thrown(() => parseTestsConfig('tests:\n  - name: a\n    type: io\n    expectd: 1\n', 'a'));
    expect(unknown.message).toContain('Unbekannter Schlüssel "expectd"');
    expect(unknown.translate('en')).toBe('Exercise "a": tests.yaml is invalid: Unknown key "expectd" (tests.0).');
    const dup = thrown(() => parseTestsConfig('tests:\n  - {name: a, type: io, expected: 1}\n  - {name: a, type: io, expected: 2}\n', 'a'));
    expect(dup.translate('en')).toBe('Exercise "a": tests.yaml is invalid: test name "a" appears twice.');
  });

  it('translates exam.json errors', () => {
    const e = thrown(() => parseExamConfig('{"mode":"exam","title":""}'));
    expect(e.message).toBe('exam.json ist ungültig: title darf nicht leer sein (title).');
    expect(e.translate('en')).toBe('exam.json is invalid: title must not be empty (title).');
    expect(thrown(() => parseExamConfig('{nope')).translate('en')).toMatch(/^exam\.json is not valid JSON \(/);
  });

  it('is an Error with the right name', () => {
    const e = new ExerciseError('package.empty');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('ExerciseError');
    expect(e.message).toBe('Das ZIP ist leer.');
    expect(e.translate('en')).toBe('The ZIP is empty.');
  });
});

describe('references', () => {
  it('round-trips params that contain separators', () => {
    const r = ref('package.badPath', { name: 'a|b "c" §' });
    expect(translateRef('en', r)).toBe('Invalid file path in the ZIP: "a|b "c" §".');
    expect(translateRef('de', r)).toBe('Ungültiger Dateipfad im ZIP: „a|b "c" §“.');
  });
  it('leaves plain text alone', () => {
    expect(translateRef('en', 'just text')).toBe('just text');
  });
  it('translateMessage resolves nested references in params', () => {
    expect(translateMessage('en', 'exercise.filePathProblem', { path: 'x', problem: ref('schema.pathNotJava') })).toBe(
      'File path "x" must end in .java.',
    );
  });
});

describe('dictionaries', () => {
  it('have the same placeholders in both languages', () => {
    const flat = (o: Record<string, unknown>, prefix = ''): Record<string, string> =>
      Object.entries(o).reduce<Record<string, string>>(
        (acc, [k, v]) => (typeof v === 'string' ? { ...acc, [prefix + k]: v } : { ...acc, ...flat(v as Record<string, unknown>, `${prefix}${k}.`) }),
        {},
      );
    const d = flat(de);
    const e = flat(en);
    for (const [key, text] of Object.entries(d)) {
      const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(names(e[key]!), key).toEqual(names(text));
    }
  });
});
