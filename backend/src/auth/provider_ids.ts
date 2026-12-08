// Ids of the login providers this build knows. Kept free of imports so config.ts can validate against it.
export const KNOWN_PROVIDER_IDS = ['email'] as const;
export type KnownProviderId = (typeof KNOWN_PROVIDER_IDS)[number];
