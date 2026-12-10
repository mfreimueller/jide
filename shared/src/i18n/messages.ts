// User-facing messages of the shared package (broken exercise packages, exam.json, workspace access), in both
// languages. `ExerciseError` / `ExamConfigError` carry a key + params; their `.message` stays German (logs,
// backend fallbacks); `translate(lang)` gives the text in the language of whoever reads it.
import { createT, type Dict, type KeyPath, type Lang, type Params } from './index.js';

export const de = {
  schema: {
    unknownKey: 'Unbekannter Schlüssel {keys}',
    pathEmpty: 'ist leer',
    pathRelative: 'muss relativ sein',
    pathParent: 'darf kein ".." enthalten',
    pathNotSvg: 'muss auf .svg enden',
    pathNotJava: 'muss auf .java enden',
  },
  exercise: {
    scoped: 'Aufgabe "{name}": {problem}',
    idText: 'id fehlt oder ist kein Text',
    idChars: 'id darf nur Kleinbuchstaben, Ziffern und Bindestriche enthalten',
    titleText: 'title fehlt oder ist kein Text',
    titleEmpty: 'title darf nicht leer sein',
    pathText: 'path fehlt oder ist kein Text',
    editableBool: 'editable muss true oder false sein',
    filesList: 'files fehlt oder ist keine Liste',
    filesEmpty: 'files darf nicht leer sein',
    harnessAppendText: 'harness.appendTo fehlt oder ist kein Text',
    harnessFileText: 'harness.file fehlt oder ist kein Text',
    mainFileText: 'mainFile fehlt oder ist kein Text',
    objectBenchBool: 'objectBench muss true oder false sein',
    imageTitleText: 'title muss ein Text sein',
    imagesList: 'images muss eine Liste sein',
    kindEnum: 'kind muss pflicht, uebung oder bonus sein',
    yamlSyntax: 'exercise.yaml ist kein gültiges YAML ({detail}).',
    difficultyGone: 'exercise.yaml ist ungültig: difficulty gibt es nicht mehr – bitte kind: pflicht, uebung oder bonus verwenden.',
    yamlInvalid: 'exercise.yaml ist ungültig: {issue}{where}.',
    filePathProblem: 'Dateipfad "{path}" {problem}.',
    filePathDuplicate: 'Dateipfad "{path}" ist doppelt aufgeführt.',
    mainFileMissing: 'exercise.yaml ist ungültig: mainFile fehlt oder ist kein Text (mainFile).',
    mainFileNotListed: 'mainFile "{path}" ist nicht in files aufgeführt.',
    harnessNeedsMain: 'harness braucht eine mainFile.',
    harnessNotListed: 'harness.appendTo "{path}" ist nicht in files aufgeführt.',
    imagePathProblem: 'Bildpfad "{path}" {problem}.',
    imagePathDuplicate: 'Bildpfad "{path}" ist doppelt aufgeführt.',
    imagePathInFiles: 'Bildpfad "{path}" steht auch in files.',
    yamlMissing: 'Datei exercise.yaml fehlt.',
    fileMissing: 'Datei files/{path} fehlt.',
    imageMissing: 'Bilddatei files/{path} fehlt.',
    imageTooBig: 'Bilddatei files/{path} ist größer als 2 MB.',
    harnessMissing: 'Harness-Datei {path} fehlt.',
    assignmentMissing: 'Datei aufgabe.md fehlt.',
    ioNeedsMain: 'io-Tests brauchen eine mainFile.',
  },
  tests: {
    nameText: 'name fehlt oder ist kein Text',
    nameEmpty: 'name darf nicht leer sein',
    expectedType: 'expected fehlt oder ist kein Text, keine Zahl und kein true/false',
    timeoutText: 'timeout muss Text wie "2s" oder "500ms" sein',
    timeoutForm: 'timeout muss die Form "2s" oder "500ms" haben',
    timeoutPositive: 'timeout muss größer als 0 sein',
    timeoutMax: 'timeout darf höchstens 30s sein',
    inputText: 'input muss Text sein',
    matchEnum: 'match muss exact, contains, trimmed oder lines sein',
    expectedEmpty: 'expected darf bei match: contains oder lines nicht leer sein',
    callText: 'call muss Text sein',
    callEmpty: 'call darf nicht leer sein',
    codeText: 'code muss Text sein',
    codeEmpty: 'code darf nicht leer sein',
    matchOnlyIo: 'match gibt es nur bei Tests vom Typ io',
    checkNeeds: 'Ein check-Test braucht call oder code',
    checkBoth: 'Ein check-Test darf nicht call und code gleichzeitig haben',
    expectedMissing: 'expected fehlt (call braucht einen erwarteten Wert)',
    expectedWithCode: 'expected ist bei code nicht erlaubt (der Code gibt true oder false zurück)',
    typeEnum: 'type muss io oder check sein',
    testsList: 'tests fehlt oder ist keine Liste',
    testsEmpty: 'tests darf nicht leer sein',
    yamlSyntax: 'tests.yaml ist kein gültiges YAML ({detail}).',
    yamlInvalid: 'tests.yaml ist ungültig: {issue}{where}.',
    duplicateName: 'tests.yaml ist ungültig: Testname "{name}" kommt doppelt vor.',
  },
  exam: {
    modeExam: 'mode fehlt oder ist nicht "exam"',
    titleText: 'title fehlt oder ist kein Text',
    titleEmpty: 'title darf nicht leer sein',
    handInPathText: 'handInPath muss Text sein',
    handInPathEmpty: 'handInPath darf nicht leer sein',
    jdkPathText: 'jdkPath muss Text oder null sein',
    allowTestsBool: 'allowTests muss true oder false sein',
    languageEnum: 'language muss "de" oder "en" sein',
    notObject: 'exam.json muss ein Objekt sein',
    jsonSyntax: 'exam.json ist kein gültiges JSON ({detail}).',
    invalid: 'exam.json ist ungültig: {issue}{where}.',
  },
  package: {
    symlinks: 'Das ZIP enthält symbolische Links. Diese sind nicht erlaubt.',
    badPathLong: 'Ungültiger Dateipfad im ZIP: „{name}“. Pfade müssen relativ sein und dürfen kein „..“ enthalten.',
    badPath: 'Ungültiger Dateipfad im ZIP: „{name}“.',
    tooManyFiles: 'Das ZIP enthält zu viele Dateien (höchstens {max}).',
    tooBigUnzipped: 'Das ZIP ist entpackt zu groß (höchstens {mb} MB).',
    notZip: 'Die Datei ist kein gültiges ZIP-Archiv.',
    duplicate: 'Die Datei „{name}“ kommt im ZIP doppelt vor.',
    yamlMissing: 'Datei exercise.yaml fehlt. Sie muss im ZIP direkt oder in genau einem Aufgabenordner liegen (z. B. summe/exercise.yaml).',
    empty: 'Das ZIP ist leer.',
    tooBigZip: 'Das Programm ist zu groß für eine ZIP-Datei (höchstens {mb} MB).',
  },
  source: {
    markerNotAlone: 'Die Markierung {marker} muss allein in ihrer Zeile stehen.',
    noOpenSolution: '{marker} ohne vorheriges //@solution.',
    nested: '//@solution innerhalb eines offenen Blocks (Blöcke dürfen nicht verschachtelt sein).',
    starterTwice: 'Zweites //@starter im selben Block.',
    unclosed: 'Der Block ab //@solution ist nicht mit //@end geschlossen.',
    rangeInvalid: 'Ungültige Zeilenauswahl.',
    overlapsBlock: 'Die Auswahl überschneidet sich mit einem bestehenden Lösungsblock.',
  },
  workspace: {
    notInExercise: 'Aufgabe "{id}": Datei {path} gehört nicht zur Aufgabe.',
    readOnly: 'Aufgabe "{id}": Datei {path} ist schreibgeschützt.',
  },
};

export type MsgKey = KeyPath<typeof de>;

export const en: Dict<typeof de> = {
  schema: {
    unknownKey: 'Unknown key {keys}',
    pathEmpty: 'is empty',
    pathRelative: 'must be relative',
    pathParent: 'must not contain ".."',
    pathNotSvg: 'must end in .svg',
    pathNotJava: 'must end in .java',
  },
  exercise: {
    scoped: 'Exercise "{name}": {problem}',
    idText: 'id is missing or not text',
    idChars: 'id may only contain lowercase letters, digits and hyphens',
    titleText: 'title is missing or not text',
    titleEmpty: 'title must not be empty',
    pathText: 'path is missing or not text',
    editableBool: 'editable must be true or false',
    filesList: 'files is missing or not a list',
    filesEmpty: 'files must not be empty',
    harnessAppendText: 'harness.appendTo is missing or not text',
    harnessFileText: 'harness.file is missing or not text',
    mainFileText: 'mainFile is missing or not text',
    objectBenchBool: 'objectBench must be true or false',
    imageTitleText: 'title must be text',
    imagesList: 'images must be a list',
    kindEnum: 'kind must be pflicht, uebung or bonus',
    yamlSyntax: 'exercise.yaml is not valid YAML ({detail}).',
    difficultyGone: 'exercise.yaml is invalid: difficulty no longer exists – please use kind: pflicht, uebung or bonus.',
    yamlInvalid: 'exercise.yaml is invalid: {issue}{where}.',
    filePathProblem: 'File path "{path}" {problem}.',
    filePathDuplicate: 'File path "{path}" is listed twice.',
    mainFileMissing: 'exercise.yaml is invalid: mainFile is missing or not text (mainFile).',
    mainFileNotListed: 'mainFile "{path}" is not listed in files.',
    harnessNeedsMain: 'harness needs a mainFile.',
    harnessNotListed: 'harness.appendTo "{path}" is not listed in files.',
    imagePathProblem: 'Image path "{path}" {problem}.',
    imagePathDuplicate: 'Image path "{path}" is listed twice.',
    imagePathInFiles: 'Image path "{path}" is also in files.',
    yamlMissing: 'File exercise.yaml is missing.',
    fileMissing: 'File files/{path} is missing.',
    imageMissing: 'Image file files/{path} is missing.',
    imageTooBig: 'Image file files/{path} is larger than 2 MB.',
    harnessMissing: 'Harness file {path} is missing.',
    assignmentMissing: 'File aufgabe.md is missing.',
    ioNeedsMain: 'io tests need a mainFile.',
  },
  tests: {
    nameText: 'name is missing or not text',
    nameEmpty: 'name must not be empty',
    expectedType: 'expected is missing or is not text, a number or true/false',
    timeoutText: 'timeout must be text like "2s" or "500ms"',
    timeoutForm: 'timeout must look like "2s" or "500ms"',
    timeoutPositive: 'timeout must be greater than 0',
    timeoutMax: 'timeout must be at most 30s',
    inputText: 'input must be text',
    matchEnum: 'match must be exact, contains, trimmed or lines',
    expectedEmpty: 'expected must not be empty with match: contains or lines',
    callText: 'call must be text',
    callEmpty: 'call must not be empty',
    codeText: 'code must be text',
    codeEmpty: 'code must not be empty',
    matchOnlyIo: 'match only exists for tests of type io',
    checkNeeds: 'A check test needs call or code',
    checkBoth: 'A check test must not have both call and code',
    expectedMissing: 'expected is missing (call needs an expected value)',
    expectedWithCode: 'expected is not allowed with code (the code returns true or false)',
    typeEnum: 'type must be io or check',
    testsList: 'tests is missing or not a list',
    testsEmpty: 'tests must not be empty',
    yamlSyntax: 'tests.yaml is not valid YAML ({detail}).',
    yamlInvalid: 'tests.yaml is invalid: {issue}{where}.',
    duplicateName: 'tests.yaml is invalid: test name "{name}" appears twice.',
  },
  exam: {
    modeExam: 'mode is missing or not "exam"',
    titleText: 'title is missing or not text',
    titleEmpty: 'title must not be empty',
    handInPathText: 'handInPath must be text',
    handInPathEmpty: 'handInPath must not be empty',
    jdkPathText: 'jdkPath must be text or null',
    allowTestsBool: 'allowTests must be true or false',
    languageEnum: 'language must be "de" or "en"',
    notObject: 'exam.json must be an object',
    jsonSyntax: 'exam.json is not valid JSON ({detail}).',
    invalid: 'exam.json is invalid: {issue}{where}.',
  },
  package: {
    symlinks: 'The ZIP contains symbolic links. These are not allowed.',
    badPathLong: 'Invalid file path in the ZIP: "{name}". Paths must be relative and must not contain "..".',
    badPath: 'Invalid file path in the ZIP: "{name}".',
    tooManyFiles: 'The ZIP contains too many files (at most {max}).',
    tooBigUnzipped: 'The ZIP is too large when unpacked (at most {mb} MB).',
    notZip: 'The file is not a valid ZIP archive.',
    duplicate: 'The file "{name}" appears twice in the ZIP.',
    yamlMissing: 'File exercise.yaml is missing. It must be directly in the ZIP or in exactly one exercise folder (e.g. sum/exercise.yaml).',
    empty: 'The ZIP is empty.',
    tooBigZip: 'The program is too large for a ZIP file (at most {mb} MB).',
  },
  source: {
    markerNotAlone: 'The marker {marker} must be alone on its line.',
    noOpenSolution: '{marker} without a preceding //@solution.',
    nested: '//@solution inside an open block (blocks must not be nested).',
    starterTwice: 'Second //@starter in the same block.',
    unclosed: 'The block starting at //@solution is not closed with //@end.',
    rangeInvalid: 'Invalid line selection.',
    overlapsBlock: 'The selection overlaps an existing solution block.',
  },
  workspace: {
    notInExercise: 'Exercise "{id}": file {path} is not part of the exercise.',
    readOnly: 'Exercise "{id}": file {path} is read-only.',
  },
};

const translators = { de: createT(de), en: createT(en) };

// A message that is itself a parameter of another message (zod issue texts, path problems) is written as a
// reference "§key" or "§key|{json params}" so it can be translated later, in whichever language is wanted.
const REF = '§';

/** Marks a message key (with params) for use as a zod error text or as a parameter of another message. */
export function ref(key: MsgKey, params?: Params): string {
  return params ? `${REF}${key}|${JSON.stringify(params)}` : `${REF}${key}`;
}

function resolve(lang: Lang, value: string | number): string | number {
  if (typeof value !== 'string' || !value.startsWith(REF)) return value;
  const body = value.slice(REF.length);
  const bar = body.indexOf('|');
  const key = (bar < 0 ? body : body.slice(0, bar)) as MsgKey;
  let params: Params | undefined;
  if (bar >= 0) {
    try {
      params = JSON.parse(body.slice(bar + 1)) as Params;
    } catch {
      return value;
    }
  }
  return translateMessage(lang, key, params);
}

/** Text of a message key in `lang`; `§` references among the params are translated too. */
export function translateMessage(lang: Lang, key: MsgKey, params?: Params): string {
  const resolved = params ? Object.fromEntries(Object.entries(params).map(([k, v]) => [k, resolve(lang, v)])) : undefined;
  return translators[lang](key, resolved);
}

/** Resolves a text that may be a reference (`ref(...)`, e.g. a zod issue message); anything else is returned as is. */
export function translateRef(lang: Lang, text: string): string {
  return String(resolve(lang, text));
}
