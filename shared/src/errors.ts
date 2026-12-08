import type { Lang, Params } from "./i18n/index.js";
import { translateMessage, type MsgKey } from "./i18n/messages.js";

/**
 * Base of the user-facing errors of this package: a stable message key + params. `.message` is always the
 * German text (logs, backend fallbacks); `translate(lang)` gives it in the reader's language.
 */
abstract class KeyedError extends Error {
  readonly key: MsgKey;
  readonly params: Params | undefined;
  constructor(key: MsgKey, params?: Params) {
    super(translateMessage("de", key, params));
    this.key = key;
    this.params = params;
  }
  translate(lang: Lang): string {
    return translateMessage(lang, this.key, this.params);
  }
}

/** Error about a broken exercise package; German `.message`, `translate(lang)` for the reader. */
export class ExerciseError extends KeyedError {
  constructor(key: MsgKey, params?: Params) {
    super(key, params);
    this.name = "ExerciseError";
  }
}

/** Error about a broken exam.json; German `.message`, `translate(lang)` for the reader. */
export class ExamConfigError extends KeyedError {
  constructor(key: MsgKey, params?: Params) {
    super(key, params);
    this.name = "ExamConfigError";
  }
}
