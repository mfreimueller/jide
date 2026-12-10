import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exerciseIdOfZip } from './zip_id.js';

const yaml = strToU8('id: summe\ntitle: Summe\n');

describe('exerciseIdOfZip', () => {
	it('reads the id at the root and in one top-level folder', () => {
		expect(exerciseIdOfZip(zipSync({ 'exercise.yaml': yaml, 'aufgabe.md': strToU8('x') }))).toBe('summe');
		expect(exerciseIdOfZip(zipSync({ 'summe/exercise.yaml': yaml }))).toBe('summe');
	});
	it('returns null for no yaml, a bad yaml, a missing id and non-zip data', () => {
		expect(exerciseIdOfZip(zipSync({ 'aufgabe.md': strToU8('x') }))).toBeNull();
		expect(exerciseIdOfZip(zipSync({ 'exercise.yaml': strToU8('id: [\n') }))).toBeNull();
		expect(exerciseIdOfZip(zipSync({ 'exercise.yaml': strToU8('title: x\n') }))).toBeNull();
		expect(exerciseIdOfZip(strToU8('not a zip'))).toBeNull();
	});
	it('ignores a deeper exercise.yaml', () => {
		expect(exerciseIdOfZip(zipSync({ 'a/b/exercise.yaml': yaml }))).toBeNull();
	});
});
