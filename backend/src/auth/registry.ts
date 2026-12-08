import { config } from '../config.js';
import type { LoginProvider } from './provider.js';
import { KNOWN_PROVIDER_IDS, type KnownProviderId } from './provider_ids.js';
import { emailProvider } from './providers/email.js';

// Register a new provider here and add its id to provider_ids.ts.
const KNOWN: Record<KnownProviderId, LoginProvider> = {
  email: emailProvider,
};

// The providers named in LOGIN_PROVIDERS, in config order. Ids are checked at startup by validateConfig().
export function enabledProviders(): LoginProvider[] {
  return config().loginProviders.map((id) => {
    const provider = (KNOWN as Record<string, LoginProvider | undefined>)[id];
    if (!provider) throw new Error(`Unknown login provider "${id}" (known: ${KNOWN_PROVIDER_IDS.join(', ')})`);
    return provider;
  });
}
