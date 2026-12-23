// The commands of the editor for code as a whole: from symbol to symbol, and
// those that reach beyond one editor, to other files and to the terminal,
// which they ask of the plugin (Ide). Nothing here knows Obsidian, so the
// tests run with Node.js alone.
import { EditorSelection, Facet } from '@codemirror/state';
import type { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { nextOf, occurrencesOf, wordAt } from './symbols.ts';

/** What the plugin does for a command that one editor cannot do alone. Each says whether there was something to do. */
export interface Ide {
	goToDefinition(view: EditorView): boolean;
	findUsages(view: EditorView): boolean;
	showStructure(view: EditorView): boolean;
	goBack(): boolean;
	goForward(): boolean;
	toggleTerminal(): boolean;
	runFile(): boolean;
}

/** The plugin that an editor belongs to. */
export const ideFacet = Facet.define<Ide, Ide | null>({ combine: (values) => values[0] ?? null });

/** A command that the plugin does. */
export const ask = (what: keyof Ide) => (view: EditorView): boolean => view.state.facet(ideFacet)?.[what](view) ?? false;

export interface Symbol {
	name: string;
	from: number;
	to: number;
}

/** The symbol under the cursor, or the selected text when it is on one line. */
export function symbolAt(state: EditorState): Symbol | null {
	const { head, from, to, empty } = state.selection.main;
	const line = state.doc.lineAt(head);
	if (!empty) return from >= line.from && to <= line.to ? { name: state.sliceDoc(from, to), from, to } : null;
	const word = wordAt(line.text, head - line.from);
	return word && { name: line.text.slice(word.from, word.to), from: line.from + word.from, to: line.from + word.to };
}

/** Moves the cursor to the same place in the next occurrence of its symbol, or the one before, going round at the end of the file. */
const jump = (forward: boolean) => (view: EditorView): boolean => {
	const symbol = symbolAt(view.state);
	if (!symbol) return false;
	const { main } = view.state.selection;
	const next = nextOf(occurrencesOf(symbol.name, view.state.doc.toString()), symbol.from, forward);
	if (next === null) return false;
	const by = next - symbol.from;
	view.dispatch({
		selection: EditorSelection.single(main.anchor + by, main.head + by),
		effects: EditorView.scrollIntoView(main.head + by, { y: 'nearest', yMargin: 60 }),
		userEvent: 'select',
	});
	return true;
};

export const nextSymbol = jump(true);
export const previousSymbol = jump(false);

/** Selects the symbol under the cursor everywhere in the file, to type another name over all of them. */
export function selectSymbol(view: EditorView): boolean {
	const symbol = symbolAt(view.state);
	if (!symbol) return false;
	const places = occurrencesOf(symbol.name, view.state.doc.toString());
	if (places.length === 0) return false;
	view.dispatch({
		selection: EditorSelection.create(
			places.map((from) => EditorSelection.range(from, from + symbol.name.length)),
			Math.max(0, places.indexOf(symbol.from)),
		),
		userEvent: 'select',
	});
	return true;
}

/** Joins the line with the one below, or the selected lines into one, a space in place of the break and the indent. */
export function joinLines(view: EditorView): boolean {
	const { state } = view;
	if (state.readOnly) return false;
	const changes: { from: number; to: number; insert: string }[] = [];
	let done = -1;
	for (const range of state.selection.ranges) {
		const first = state.doc.lineAt(range.from).number;
		const last = Math.max(first + 1, state.doc.lineAt(range.to).number);
		for (let number = Math.max(first, done); number < Math.min(last, state.doc.lines); number++) {
			const line = state.doc.line(number), next = state.doc.line(number + 1);
			const from = line.from + line.text.trimEnd().length;
			const to = next.from + (next.text.length - next.text.trimStart().length);
			changes.push({ from, to, insert: from === line.from || to === next.to ? '' : ' ' });
			done = number + 1;
		}
	}
	if (changes.length === 0) return false;
	view.dispatch({ changes, scrollIntoView: true, userEvent: 'input' });
	return true;
}
