import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, levenshtein, matchNames, likelyDuplicates } from './names.ts';

const list = ['Aling Nena', 'Liza Cruz', 'Lisa Cruz', 'Jun-Jun', 'José Rizal'].map((n, i) => ({ id: String(i), name: n, name_normalized: normalizeName(n) }));

test('normalizeName strips accents, case and punctuation', () => {
	assert.equal(normalizeName('  José   RIZAL! '), 'jose rizal');
	assert.equal(normalizeName('Jun-Jun'), 'jun jun');
});

test('levenshtein', () => {
	assert.equal(levenshtein('liza', 'lisa'), 1);
	assert.equal(levenshtein('', 'abc'), 3);
});

test('matchNames: prefix (any word) first, then fuzzy', () => {
	assert.deepEqual(matchNames('nen', list).map((c) => c.name), ['Aling Nena']);
	assert.deepEqual(matchNames('liza', list).map((c) => c.name), ['Liza Cruz', 'Lisa Cruz']);
	assert.deepEqual(matchNames('jose', list).map((c) => c.name), ['José Rizal']);
	assert.deepEqual(matchNames('', list), []);
});

test('likelyDuplicates finds near-identical names', () => {
	assert.deepEqual(likelyDuplicates(list[1]!, list).map((c) => c.name), ['Lisa Cruz']);
});
