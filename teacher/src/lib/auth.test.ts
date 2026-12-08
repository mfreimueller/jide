import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'jide.teacher.session';
const teacher = { id: 1, email: 'a@school.edu', displayName: 'Anna' };

function stubStorage(initial: Record<string, string> = {}) {
	const data = { ...initial };
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => data[k] ?? null,
		setItem: (k: string, v: string) => void (data[k] = v),
		removeItem: (k: string) => void delete data[k]
	});
	return data;
}

async function freshAuth() {
	vi.resetModules();
	return (await import('./auth.svelte.js')).auth;
}

describe('auth.extend', () => {
	beforeEach(() => vi.unstubAllGlobals());

	it('stores the new expiry so a reload after the original one stays signed in', async () => {
		const data = stubStorage({
			[KEY]: JSON.stringify({ token: 't', teacher, expiresAt: new Date(Date.now() + 1000).toISOString() })
		});
		const auth = await freshAuth();
		expect(auth.signedIn).toBe(true);
		const later = new Date(Date.now() + 30 * 86_400_000).toISOString();
		auth.extend(later);
		expect(JSON.parse(data[KEY]!)).toEqual({ token: 't', teacher, expiresAt: later });
	});

	it('does nothing when signed out', async () => {
		const data = stubStorage();
		const auth = await freshAuth();
		auth.extend(new Date().toISOString());
		expect(data[KEY]).toBeUndefined();
	});

	it('still drops a stored session whose expiry has passed', async () => {
		const data = stubStorage({ [KEY]: JSON.stringify({ token: 't', teacher, expiresAt: new Date(Date.now() - 1000).toISOString() }) });
		const auth = await freshAuth();
		expect(auth.signedIn).toBe(false);
		expect(data[KEY]).toBeUndefined();
	});
});
