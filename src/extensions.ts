// What the editor is made of: the same for every file, and, each in a
// compartment, what the settings, the file and the theme change. All the
// editors share one of each: a compartment given the same extension again is
// left alone, and its gutters are not made anew.
import { Platform } from 'obsidian';
import { autocompletion, closeBrackets } from '@codemirror/autocomplete';
import { history } from '@codemirror/commands';
import { bracketMatching, codeFolding, foldGutter, indentOnInput, indentUnit } from '@codemirror/language';
import { highlightSelectionMatches, search } from '@codemirror/search';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import * as cm from '@codemirror/view';
import { EditorView, keymap } from '@codemirror/view';
import { indentationMarkers } from '@replit/codemirror-indentation-markers';
import { createSearchPanel } from './search-panel';
import type { PluginSettings } from './settings';
import { keyBindings } from './shortcuts';

/** The settings that change the editor itself. */
export type EditorSettings = Pick<PluginSettings, 'lineNumbers' | 'codeFolding' | 'wordWrap' | 'fontFamily' | 'fontSize' | 'tabSize' | 'indentGuides' | 'shortcuts'>;

/** Whether Mod is Cmd, and keys are shown as on a Mac. */
export const APPLE = Platform.isMacOS || Platform.isIosApp;

const none: Extension = [];

/** Makes each thing when it is first asked for, and gives the same one from then on. */
function keep<K, V>(make: (key: K) => V): (key: K) => V {
	const made = new Map<K, V>();
	return (key) => {
		let value = made.get(key);
		if (value === undefined) made.set(key, value = make(key));
		return value;
	};
}

/** An extension that a setting turns on or off. */
const toggled = (make: () => Extension) => keep((on: boolean) => on ? make() : none);

const numbered = toggled(() => [cm.lineNumbers(), cm.highlightActiveLineGutter()]);
const folding = toggled(() => [codeFolding(), foldGutter()]);
const wrapped = toggled(() => EditorView.lineWrapping);
const guides = toggled(() => indentationMarkers());

const font = keep((css: string) => {
	const [fontSize, fontFamily] = css.split('\n');
	return EditorView.theme({
		'.cm-content': { fontFamily, fontSize },
		'.cm-gutters': { fontSize },
	});
});

const tabs = keep((size: number): Extension => [
	EditorState.tabSize.of(size),
	indentUnit.of(' '.repeat(size)),
]);

// The keys of the commands, those of folding only while it is on. The keys of
// the suggestions come first, as in autocompletion's own keymap, which is off.
const keys = keep((json: string): Extension => {
	const [shortcuts, folding] = JSON.parse(json) as [PluginSettings['shortcuts'], boolean];
	const { suggestions, others } = keyBindings(shortcuts, APPLE, folding, Platform.isDesktop);
	return [Prec.highest(keymap.of(suggestions)), keymap.of(others)];
});

// The gutters stand in this order.
const BY_SETTINGS = ([
	(settings) => numbered(settings.lineNumbers),
	(settings) => folding(settings.codeFolding),
	(settings) => wrapped(settings.wordWrap),
	(settings) => font(`${settings.fontSize}px\n${settings.fontFamily || 'inherit'}`),
	(settings) => tabs(settings.tabSize),
	(settings) => guides(settings.indentGuides),
	(settings) => keys(JSON.stringify([settings.shortcuts, settings.codeFolding])),
] satisfies ((settings: EditorSettings) => Extension)[]).map((extension) => ({ extension, compartment: new Compartment() }));

const languageCompartment = new Compartment();
const themeCompartment = new Compartment();

// What no setting changes.
const always = keep((): Extension => {
	const typing = [
		history(),
		closeBrackets(),
		indentOnInput(),
		// Its keys are among the shortcuts.
		autocompletion({ defaultKeymap: false }),
		search({ createPanel: createSearchPanel }),
	];
	// Alt and a click add a cursor, as Ctrl or Cmd and a click go to the
	// definition (view.ts); Alt and a drag select a rectangle.
	const cursors = [
		EditorState.allowMultipleSelections.of(true),
		EditorView.clickAddsSelectionRange.of((evt) => evt.altKey),
		cm.rectangularSelection(),
		cm.crosshairCursor(),
		// Several cursors are only seen when CodeMirror draws them.
		cm.drawSelection(),
		cm.dropCursor(),
	];
	const marks = [
		cm.highlightActiveLine(),
		cm.highlightSpecialChars(),
		bracketMatching(),
		// The symbol under the cursor, too.
		highlightSelectionMatches({ highlightWordAroundCursor: true }),
	];
	return [typing, cursors, marks];
});

/** What is made at once, or only later: a language, a theme. */
export type Later = Extension | Promise<Extension>;

const now = (made: Later): Extension => made instanceof Promise ? none : made;

/** The extensions of a new state, without the language and the theme while they are not made yet. */
export function extensionsFor(settings: EditorSettings, language: Later, theme: Later): Extension {
	return [
		languageCompartment.of(now(language)),
		// Before the theme, so that the font goes over the one of a theme.
		BY_SETTINGS.map(({ compartment, extension }) => compartment.of(extension(settings))),
		themeCompartment.of(now(theme)),
		always(null),
	];
}

/** Puts extensions into their compartments, where others are there. */
function put(editor: EditorView, wanted: [Compartment, Extension][]): void {
	const effects = wanted
		.filter(([compartment, extension]) => compartment.get(editor.state) !== extension)
		.map(([compartment, extension]) => compartment.reconfigure(extension));
	if (effects.length > 0) editor.dispatch({ effects });
}

export function putSettings(editor: EditorView, settings: EditorSettings): void {
	put(editor, BY_SETTINGS.map(({ compartment, extension }) => [compartment, extension(settings)]));
}

export function putLanguage(editor: EditorView, language: Extension): void {
	put(editor, [[languageCompartment, language]]);
}

export function putTheme(editor: EditorView, theme: Extension): void {
	put(editor, [[themeCompartment, theme]]);
}
