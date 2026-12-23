import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorSelection, EditorState } from '@codemirror/state';
import type { StateCommand } from '@codemirror/state';
import { indentLess, indentMore } from './indent.ts';

// Runs a command on a text with selections, each [anchor, head], and gives the text and the selections after it.
function run(command: StateCommand, doc: string, selections: [number, number][], tabSize = 4) {
	let state = EditorState.create({
		doc,
		selection: EditorSelection.create(selections.map(([anchor, head]) => EditorSelection.range(anchor, head))),
		extensions: [EditorState.allowMultipleSelections.of(true), EditorState.tabSize.of(tabSize)],
	});
	assert.equal(command({ state, dispatch: (tr) => { state = tr.state; } }), true);
	return { doc: state.doc.toString(), selections: state.selection.ranges.map(({ anchor, head }) => [anchor, head]) };
}

test('Tab puts spaces of the tab size at every cursor', () => {
	assert.deepEqual(run(indentMore, 'ab\ncd', [[1, 1], [4, 4]], 2), { doc: 'a  b\nc  d', selections: [[3, 3], [8, 8]] });
});

test('Tab indents every line of a selection, and the selection stays on its text', () => {
	assert.deepEqual(run(indentMore, 'ab\ncd\nef', [[4, 1]]), { doc: '    ab\n    cd\nef', selections: [[12, 5]] });
});

test('Tab indents a line that two selections touch once', () => {
	assert.equal(run(indentMore, 'abcdef\ngh', [[0, 2], [4, 8]]).doc, '    abcdef\n    gh');
});

test('Shift+Tab takes up to the tab size of spaces off the lines of every selection', () => {
	assert.equal(run(indentLess, '      a\n  b\nc\n    d', [[8, 9], [0, 0], [17, 17]]).doc, '  a\nb\nc\nd');
});

test('Shift+Tab on lines without spaces at their start changes nothing', () => {
	assert.deepEqual(run(indentLess, 'a\n\tb', [[0, 4]]), { doc: 'a\n\tb', selections: [[0, 4]] });
});
