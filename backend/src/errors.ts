import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Lang, Params } from '@jide/shared/i18n';
import { translate, type MsgKey } from './i18n.js';

/**
 * An error the API answers with `{ error: code, message }`. The message is a dictionary key, translated per
 * request by `localized()`; `message` itself is the German text (logs, tests without a request).
 * The `code` is never translated.
 */
export class AppError extends Error {
  constructor(
    public readonly status: ContentfulStatusCode,
    public readonly code: string,
    public readonly key: MsgKey | null,
    public readonly params?: Params,
    rawText?: string,
    private readonly translateRaw?: (lang: Lang) => string
  ) {
    super(key ? translate('de', key, params) : (rawText ?? code));
  }

  /** An error whose text is not in the dictionary (e.g. a parser message); it is passed through as is. */
  static raw(status: ContentfulStatusCode, code: string, text: string): AppError {
    return new AppError(status, code, null, undefined, text);
  }

  /** An error from @jide/shared (ExerciseError ...): German `.message`, translated by the error itself. */
  static keyed(status: ContentfulStatusCode, code: string, e: { message: string; translate(lang: Lang): string }): AppError {
    return new AppError(status, code, null, undefined, e.message, (lang) => e.translate(lang));
  }

  localized(lang: Lang): string {
    if (this.translateRaw) return this.translateRaw(lang);
    return this.key ? translate(lang, this.key, this.params) : this.message;
  }
}
