import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The root of @jide/shared pulls in node:fs (workspace, packages): in the browser that crashes the page.
// The teacher web may only import types from it; values come from subpaths (@jide/shared/exercise-source, ...).
function sources(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) return sources(p);
		return /\.(ts|svelte)$/.test(name) && !name.endsWith('.test.ts') ? [p] : [];
	});
}

describe('@jide/shared in the teacher web', () => {
	it('is imported from the bare package root for types only', () => {
		const bad: string[] = [];
		for (const file of sources(resolve(__dirname, '..'))) {
			const text = readFileSync(file, 'utf8');
			for (const m of text.matchAll(/import\s+(type\s+)?([^;]*?)\s+from\s+['"]@jide\/shared['"]/gs)) {
				const clause = m[2]!;
				const onlyTypes = !!m[1] || /^\{[^}]*\}$/.test(clause) && clause.replace(/[{}]/g, '').split(',').map((s) => s.trim()).filter(Boolean).every((s) => s.startsWith('type '));
				if (!onlyTypes) bad.push(`${file}: ${m[0].replace(/\s+/g, ' ')}`);
			}
			if (/import\s+['"]@jide\/shared['"]/.test(text)) bad.push(`${file}: side-effect import`);
		}
		expect(bad).toEqual([]);
	});
});
