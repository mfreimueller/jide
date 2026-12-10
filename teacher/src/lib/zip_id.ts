import { strFromU8, unzipSync } from 'fflate';
import { parse } from 'yaml';

/**
 * The exercise id (`id:` of `exercise.yaml`) of an exercise ZIP, or null when it cannot be read (the backend then
 * reports the real problem on upload). The yaml sits at the root or in one top-level folder, as the backend expects.
 * Only that one entry is unpacked.
 */
export function exerciseIdOfZip(zip: Uint8Array): string | null {
	try {
		const files = unzipSync(zip, {
			filter: (f) => /^([^/\\]+[/\\])?exercise\.yaml$/.test(f.name) && f.originalSize <= 1024 * 1024
		});
		const names = Object.keys(files).sort((a, b) => a.length - b.length);
		if (names.length === 0) return null;
		const doc: unknown = parse(strFromU8(files[names[0]!]!));
		const id = doc && typeof doc === 'object' ? (doc as { id?: unknown }).id : undefined;
		return typeof id === 'string' ? id : null;
	} catch {
		return null;
	}
}
