import type { Context, Next } from 'hono';
import { acceptLanguage, type Lang } from '@jide/shared/i18n';

declare module 'hono' {
  interface ContextVariableMap {
    lang: Lang;
  }
}

/** Reads Accept-Language once per request; anything but de/en (or no header) means German. */
export async function langMiddleware(c: Context, next: Next) {
  c.set('lang', acceptLanguage(c.req.header('accept-language')));
  await next();
}
