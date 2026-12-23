import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorSelection, EditorState } from '@codemirror/state';
import type { TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { ask, ideFacet, joinLines, nextSymbol, previousSymbol, selectSymbol } from './ide.ts';

// What the commands use of an editor, which needs a page.
function editor(doc: string, anchor: number, head = anchor, extensions = [EditorState.allowMultipleSelections.of(true)]) {
	const view = {
		state: EditorState.create({ doc, selection: EditorSelection.single(anchor, head), extensions }),
		dispatch: (spec: TransactionSpec) => { view.state = view.state.update(spec).state; },
	};
	return view as typeof view & EditorView;
}
const ranges = ({ state }: { state: EditorState }) => state.selection.ranges.map(({ from, to }) => [from, to]);

test('the next occurrence of a symbol, the cursor at the same place in it, round the end', () => {
	const view = editor('total(x)\nsubtotal\ntotal = total', 2);
	nextSymbol(view);
	assert.deepEqual(ranges(view), [[20, 20]]);
	nextSymbol(view);
	assert.deepEqual(ranges(view), [[28, 28]]);
	nextSymbol(view);
	assert.deepEqual(ranges(view), [[2, 2]]);
	previousSymbol(view);
	assert.deepEqual(ranges(view), [[28, 28]]);
});

test('no symbol under the cursor: nothing to do', () => {
	assert.equal(nextSymbol(editor('a  b', 2)), false);
	assert.equal(selectSymbol(editor('', 0)), false);
});

test('every occurrence is selected, the one under the cursor as the main one', () => {
	const view = editor('id idx id', 8);
	selectSymbol(view);
	assert.deepEqual(ranges(view), [[0, 2], [7, 9]]);
	assert.equal(view.state.selection.mainIndex, 1);
});

test('lines are joined, with one space, and none beside an empty line', () => {
	const join = (doc: string, from: number, to = from) => {
		const view = editor(doc, from, to);
		joinLines(view);
		return view.state.doc.toString();
	};
	assert.equal(join('a(\n    b,\n    c)', 0), 'a( b,\n    c)');
	assert.equal(join('a(\n    b,\n    c)', 0, 12), 'a( b, c)');
	assert.equal(join('a\n\nb', 0), 'a\nb');
	assert.equal(joinLines(editor('last', 0)), false);
});

test('a command of the plugin does nothing in an editor without one', () => {
	assert.equal(ask('goBack')(editor('a', 0)), false);
	let asked = 0;
	const ide = { goBack: () => { asked++; return true; } };
	assert.equal(ask('goBack')(editor('a', 0, 0, [ideFacet.of(ide as never)])), true);
	assert.equal(asked, 1);
});
