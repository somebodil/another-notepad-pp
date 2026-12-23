import assert from 'node:assert/strict';
import test from 'node:test';
import { definitionFor, definitionIn, definitionsIn, nextOf, occurrencesOf, placesIn, sharedFolders, structureOf, wordAt } from './symbols.ts';

test('a word is found at the cursor, at its end too, in any script', () => {
	assert.deepEqual(wordAt('let count = 1', 6), { from: 4, to: 9 });
	assert.deepEqual(wordAt('let count = 1', 9), { from: 4, to: 9 });
	assert.deepEqual(wordAt('합계 = 값', 1), { from: 0, to: 2 });
	assert.equal(wordAt('a  b', 2), null);
	assert.equal(wordAt('', 0), null);
});

test('only whole words are occurrences', () => {
	assert.deepEqual(occurrencesOf('id', 'id idx _id id2 (id) id'), [0, 16, 20]);
	assert.deepEqual(occurrencesOf('값', '값 값들 값'), [0, 5]);
	assert.deepEqual(occurrencesOf('', 'abc'), []);
	assert.deepEqual(occurrencesOf('a', 'a.a'), [0, 2]);
});

test('the next and the previous one go round', () => {
	assert.equal(nextOf([1, 5, 9], 5, true), 9);
	assert.equal(nextOf([1, 5, 9], 9, true), 1);
	assert.equal(nextOf([1, 5, 9], 5, false), 1);
	assert.equal(nextOf([1, 5, 9], 1, false), 9);
	assert.equal(nextOf([], 1, true), null);
});

const DEFINES: [string, string, string][] = [
	['export default class Shop extends Base {', 'Shop', 'type'],
	['pub struct Point {', 'Point', 'type'],
	['impl Display for Point {', 'Point', 'type'],
	['typedef struct node Node;', 'Node', 'type'],
	['type Handler func(w Writer)', 'Handler', 'type'],
	['export async function load(url: string) {', 'load', 'function'],
	['    def total(self, rows):', 'total', 'function'],
	['func (s *Server) Start(port int) error {', 'Start', 'function'],
	['pub(crate) fn parse<T>(input: &str) -> T {', 'parse', 'function'],
	['fun main() = println()', 'main', 'function'],
	['function M.setup(opts)', 'setup', 'function'],
	['#define MAX_SIZE 10', 'MAX_SIZE', 'function'],
	['CREATE TABLE IF NOT EXISTS shop.orders (', 'orders', 'type'],
	['const add = (a, b) => a + b;', 'add', 'function'],
	['  onClick: function (evt) {', 'onClick', 'function'],
	['static int main(int argc, char **argv) {', 'main', 'function'],
	['public List<String> names(int max) {', 'names', 'function'],
	['void Shop::open(int hour)', 'open', 'function'],
	['  private async save(clear?: boolean): Promise<void> {', 'save', 'function'],
	['  render() {', 'render', 'function'],
	['deploy() {', 'deploy', 'function'],
	['let mut count = 0;', 'count', 'variable'],
	['const LIMIT: number = 3;', 'LIMIT', 'variable'],
	['int count = 0;', 'count', 'variable'],
	['rows = load()', 'rows', 'variable'],
	['name := "x"', 'name', 'variable'],
	['$total = 3;', 'total', 'variable'],
	['build: main.o', 'build', 'key'],
	['합계 = 1 + 2', '합계', 'variable'],
];
for (const [line, name, kind] of DEFINES) {
	test(`defines ${name}: ${line.trim()}`, () => {
		const found = definitionIn(line);
		assert.equal(found?.name, name);
		assert.equal(found?.kind, kind);
		assert.equal(line.slice(found.column, found.column + name.length), name);
	});
}

for (const line of ['return total(rows)', 'if (ready) {', '} else if (x) {', 'for (const a of b) {', 'while (true) {', 'load(url);', '// function old() {', '# def old():', ' * function old() {',
	'import { a } from "b";', 'a == b', 'x.y(z);', 'switch (kind) {', 'else:', 'try:', 'case 1:', 'await save();', '']) {
	test(`defines nothing: ${line}`, () => assert.equal(definitionIn(line), null));
}

const CODE = 'const a = 1;\nfunction go() {\n  const a = 2;\n  use(a);\n}\nfunction use(x) {\n}\n';

test('the definition meant is the nearest above, a function before a variable', () => {
	assert.equal(definitionFor('a', CODE, 3)?.line, 2);
	assert.equal(definitionFor('a', CODE, 0)?.line, 0);
	assert.equal(definitionFor('use', CODE, 3)?.line, 5);
	assert.equal(definitionFor('nothing', CODE, 3), null);
	assert.equal(definitionFor('x', CODE, 3), null);
});

test('the structure leaves out the variables inside', () => {
	assert.deepEqual(structureOf(CODE).map(({ name, line }) => [name, line]), [['a', 0], ['go', 1], ['use', 5]]);
	assert.equal(definitionsIn(CODE).length, 4);
	assert.deepEqual(structureOf('a = 1\r\nb = 2\r\n').map(({ line }) => line), [0, 1]);
});

test('a long line takes no time', () => {
	const start = performance.now();
	definitionsIn(`${'a '.repeat(190)}(\n`.repeat(2000) + 'x'.repeat(5_000_000));
	assert.ok(performance.now() - start < 2000);
});

test('places that programs print', () => {
	const of = (printed: string) => placesIn(printed).map(({ path, line, column }) => [path, line, column]);
	assert.deepEqual(of('src/a.ts:12:5 - error'), [['src/a.ts', 12, 5]]);
	assert.deepEqual(of('  File "/x/my file.py", line 3, in go'), [['/x/my file.py', 3, 1]]);
	assert.deepEqual(of('main.ts(12,5): error'), [['main.ts', 12, 5]]);
	assert.deepEqual(of('C:\\w\\a.cs:7'), [['C:\\w\\a.cs', 7, 1]]);
	assert.deepEqual(of('./한글.py:2'), [['./한글.py', 2, 1]]);
	assert.deepEqual(of('no place here'), []);
});

test('files near come first', () => {
	assert.equal(sharedFolders('a/b/c.ts', 'a/b/d.ts'), 2);
	assert.equal(sharedFolders('a/b/c.ts', 'x/b/d.ts'), 0);
	assert.equal(sharedFolders('c.ts', 'd.ts'), 0);
});
