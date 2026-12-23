import assert from 'node:assert/strict';
import test from 'node:test';
import { Places } from './places.ts';

const at = (path: string, line = 0) => ({ path, line, column: 0 });

test('back and forward again', () => {
	const places = new Places();
	places.leave(at('a'));
	places.leave(at('b'));
	assert.deepEqual(places.back(at('c')), at('b'));
	assert.deepEqual(places.back(at('b')), at('a'));
	assert.equal(places.back(at('a')), null);
	assert.deepEqual(places.forward(at('a')), at('b'));
	assert.deepEqual(places.forward(at('b')), at('c'));
	assert.equal(places.forward(at('c')), null);
});

test('a jump ends what was ahead, one line is kept once, and fifty places at most', () => {
	const places = new Places();
	places.leave(at('a'));
	places.back(at('b'));
	places.leave(at('c'));
	assert.equal(places.forward(at('d')), null);
	places.leave({ ...at('c'), column: 4 });
	assert.deepEqual(places.back(null), at('c'));
	for (let i = 0; i < 80; i++) places.leave(at('x', i));
	let steps = 0;
	while (places.back(null)) steps++;
	assert.equal(steps, 50);
});

test('a renamed file is still found', () => {
	const places = new Places();
	places.leave(at('a'));
	places.renamed('a', 'z');
	assert.deepEqual(places.back(null), at('z'));
});
