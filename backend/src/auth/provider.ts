import type { Context, Hono } from 'hono';
import type { Teacher } from '../lib/teachers.js';

// What a provider has verified about the person. `subject` is stable and unique per provider
// (the normalised address for `email`, the `sub` claim for OIDC, the uid for LDAP, ...).
export interface VerifiedIdentity {
  provider: string;
  subject: string;
  email?: string;
  displayName?: string;
}

export interface LoginProvider {
  /** Lowercase [a-z0-9-], e.g. 'email'. Also the id in `LOGIN_PROVIDERS` and the URL segment. */
  id: string;
  /** German UI label, e.g. 'Anmeldelink per E-Mail'. */
  label: string;
  kind: 'email-link' | 'redirect' | 'credentials';
  /** Provider-owned HTTP endpoints. They call `core.completeLogin(identity)` once the person is verified. */
  routes(core: LoginCore): Hono;
}

export interface LoginCore {
  /**
   * Finds the teacher for this identity and creates a session. 401 NO_ACCOUNT if no teacher has this
   * identity (teachers are never auto-created). `identity.provider` must be the id of the calling provider.
   * Pass the request `c` so the audit log can record the client address.
   */
  completeLogin(identity: VerifiedIdentity, c?: Context): Promise<{ token: string; expiresAt: Date; teacher: Teacher }>;
}
