// Tab and Shift+Tab. Our own, reading EditorState.tabSize: the indentUnit set
// in extensions.ts is that of the bundled @codemirror/language, not the one
// that the commands of Obsidian's CodeMirror read (esbuild.config.mjs).
import type { EditorState, Line, StateCommand } from '@codemirror/state';

/** The lines that the selections touch, each once. */
function selectedLines(state: EditorState): Line[] {
	const lines: Line[] = [];
	let next = 1;
	for (const range of state.selection.ranges) {
		const last = state.doc.lineAt(range.to).number;
		next = Math.max(next, state.doc.lineAt(range.from).number);
		for (; next <= last; next++) lines.push(state.doc.line(next));
	}
	return lines;
}

/** Spaces of the tab size at every cursor, or before every line of the selections. */
export const indentMore: StateCommand = ({ state, dispatch }) => {
	const unit = ' '.repeat(state.tabSize);
	const change = state.selection.ranges.every((range) => range.empty)
		? state.replaceSelection(unit)
		: { changes: selectedLines(state).map((line) => ({ from: line.from, insert: unit })) };
	dispatch(state.update(change, { scrollIntoView: true, userEvent: 'input.indent' }));
	return true;
};

/** Up to the tab size of spaces off the start of every line of the selections. */
export const indentLess: StateCommand = ({ state, dispatch }) => {
	const changes = selectedLines(state)
		.map((line) => ({ from: line.from, to: line.from + Math.min(/^ */.exec(line.text)![0].length, state.tabSize) }))
		.filter(({ from, to }) => to > from);
	if (changes.length > 0) dispatch(state.update({ changes, userEvent: 'input.indent' }));
	return true;
};
