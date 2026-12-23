import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Text } from '@codemirror/state';
import { Original, changeBetween, hasBom, isText, lineBreakOf, withLf } from './text.ts';

const bytes = (...b: number[]) => new Uint8Array(b);
const utf8 = (s: string) => new TextEncoder().encode(s);

test('text, also empty, Korean, emoji, and a NUL after the first 8000 bytes', () => {
	assert.equal(isText(utf8('')), true);
	assert.equal(isText(utf8('한글 😀 é\n')), true);
	assert.equal(isText(utf8(`${'a'.repeat(8000)}\0`)), true);
	assert.equal(isText(utf8('﻿with a byte order mark')), true);
});

test('not text: a NUL near the start, bytes that UTF-8 does not allow anywhere, EUC-KR, a cut character', () => {
	assert.equal(isText(bytes(0x61, 0x00, 0x62)), false);
	assert.equal(isText(utf8(`${'a'.repeat(7999)}\0`)), false);
	assert.equal(isText(new Uint8Array([...utf8('a'.repeat(1 << 20)), 0xff])), false);
	assert.equal(isText(bytes(0xc7, 0xd1, 0xb1, 0xdb)), false);
	assert.equal(isText(utf8('한').subarray(0, 2)), false);
	assert.equal(isText(bytes(0xed, 0xa0, 0x80)), false); // a lone surrogate
});

test('the byte order mark of UTF-8, and nothing shorter or else', () => {
	assert.equal(hasBom(bytes(0xef, 0xbb, 0xbf, 0x61)), true);
	assert.equal(hasBom(bytes(0xef, 0xbb, 0xbf)), true);
	assert.equal(hasBom(bytes(0xef, 0xbb)), false);
	assert.equal(hasBom(bytes(0xff, 0xfe, 0x61, 0x00)), false);
	assert.equal(hasBom(bytes()), false);
});

test('the line break of most lines', () => {
	assert.equal(lineBreakOf(''), '\n');
	assert.equal(lineBreakOf('one line'), '\n');
	assert.equal(lineBreakOf('a\nb\n'), '\n');
	assert.equal(lineBreakOf('a\r\nb\r\n'), '\r\n');
	assert.equal(lineBreakOf('a\rb\r'), '\r');
	assert.equal(lineBreakOf('a\r\nb\r\nc\n'), '\r\n');
	assert.equal(lineBreakOf('a\nb\nc\r\n'), '\n');
	assert.equal(lineBreakOf('a\r\nb\n'), '\n'); // a tie goes to "\n"
	assert.equal(lineBreakOf('\r\n'), '\r\n');
	assert.equal(lineBreakOf('a\r'), '\r');
});

test('every line break as "\\n"', () => {
	assert.equal(withLf('a\r\nb\rc\nd'), 'a\nb\nc\nd');
	const plain = 'no carriage return\n';
	assert.equal(withLf(plain), plain);
});

const apply = (before: string, after: string) => {
	const c = changeBetween(before, after);
	return c === null ? before : before.slice(0, c.from) + c.insert + before.slice(c.to);
};

test('the one span between two texts', () => {
	assert.equal(changeBetween('same', 'same'), null);
	assert.deepEqual(changeBetween('abc', 'aXc'), { from: 1, to: 2, insert: 'X' });
	assert.deepEqual(changeBetween('file\nsecond\n', 'new\nfile\nsecond\n'), { from: 0, to: 0, insert: 'new\n' });
	assert.deepEqual(changeBetween('abc', 'ab'), { from: 2, to: 3, insert: '' });
	assert.deepEqual(changeBetween('', 'x'), { from: 0, to: 0, insert: 'x' });
	assert.deepEqual(changeBetween('aaa', 'aaaa'), { from: 3, to: 3, insert: 'a' });
	for (const [before, after] of [['aaa', 'a'], ['abab', 'ab'], ['x', ''], ['😀a', '😁a'], ['ab', 'ba'], ['한글', '한국어 글']]) {
		assert.equal(apply(before, after), after);
	}
});

test('the span between two large texts is found fast', () => {
	const big = 'line of text\n'.repeat(200000);
	const t0 = performance.now();
	const c = changeBetween(big, `${big.slice(0, 1000)}X${big.slice(1000)}`);
	assert.deepEqual(c, { from: 1000, to: 1000, insert: 'X' });
	assert.ok(performance.now() - t0 < 2000);
});

const docOf = (text: string) => Text.of(text.split(/\r\n?|\n/));

test('a file that is only opened goes back as it came, mixed line breaks and all', () => {
	const data = '\ufeffa\r\nb\nc\r';
	const original = new Original(true);
	const doc = docOf(original.read(data));
	original.shownAs(doc);
	assert.equal(original.write(doc), data);
});

test('an edited file goes back with the line break of most lines and its byte order mark', () => {
	for (const data of ['\ufeffa\r\nb\r\nc\n', 'a\r\nb\r\nc\n']) {
		// Obsidian may leave the mark out of the text: the bytes told of it.
		const original = new Original(true);
		const text = original.read(data);
		assert.equal(text, 'a\r\nb\r\nc\n');
		original.shownAs(docOf(text));
		assert.equal(original.write(docOf(`x${text}`)), '\ufeffxa\r\nb\r\nc\r\n');
	}
	const plain = new Original(false);
	plain.shownAs(docOf(plain.read('a\rb\r')));
	assert.equal(plain.write(docOf('a\nb\nc\n')), 'a\rb\rc\r');
});
