import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { Lazy } from './lazy';

// The colours that Obsidian, or its theme, gives to the code blocks of notes,
// and to what lies around a text. As CSS variables they follow the light and
// the dark mode by themselves.
const obsidianColours: Extension = [
	syntaxHighlighting(HighlightStyle.define([
		{ color: 'var(--code-keyword)', tag: [tags.keyword, tags.self, tags.modifier] },
		{ color: 'var(--code-operator)', tag: [tags.operator, tags.derefOperator] },
		{ color: 'var(--code-punctuation)', tag: tags.punctuation },
		{ color: 'var(--code-string)', tag: [tags.string, tags.special(tags.string), tags.regexp, tags.attributeValue] },
		{ color: 'var(--code-value)', tag: [tags.literal, tags.atom, tags.escape, tags.unit, tags.color, tags.constant(tags.name)] },
		{ color: 'var(--code-function)', tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName, tags.labelName] },
		{ color: 'var(--code-property)', tag: [tags.variableName, tags.propertyName, tags.attributeName] },
		{ color: 'var(--code-tag)', tag: [tags.tagName, tags.typeName, tags.className, tags.namespace] },
		{ color: 'var(--code-comment)', tag: [tags.meta, tags.processingInstruction] },
		{ color: 'var(--code-comment)', fontStyle: 'italic', tag: tags.comment },
		{ color: 'var(--text-error)', tag: tags.invalid },
		{ fontWeight: 'var(--font-bold)', tag: [tags.heading, tags.strong] },
		{ fontStyle: 'italic', tag: tags.emphasis },
		{ textDecoration: 'underline', tag: [tags.link, tags.url] },
	])),
	EditorView.theme({
		'&': { color: 'var(--code-normal)' },
		'.cm-gutters': {
			color: 'var(--text-faint)',
			backgroundColor: 'transparent',
			borderInlineEnd: '1px solid var(--background-modifier-border)',
		},
		'.cm-activeLine': { backgroundColor: 'var(--background-modifier-hover)' },
		'.cm-activeLineGutter': { color: 'var(--text-muted)', backgroundColor: 'var(--background-modifier-hover)' },
		'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--caret-color, var(--text-normal))' },
		// As long as the selector of CodeMirror's own colour for an editor with the focus, which it goes over.
		'&.cm-editor > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { backgroundColor: 'var(--text-selection)' },
		'&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { backgroundColor: 'var(--text-selection)' },
	}),
];

// The names that @uiw/codemirror-themes-all gives its themes. The setting
// holds one of them, so none may go.
const PACKAGE_THEMES = `
	abcdef abyss androidstudio andromeda atomone aura basicDark basicLight bbedit bespin consoleDark consoleLight
	copilot darcula dracula duotoneDark duotoneLight eclipse githubDark githubLight gruvboxDark gruvboxLight kimbie
	material materialDark materialLight monokai monokaiDimmed nord okaidia quietlight red solarizedDark solarizedLight
	sublime tokyoNight tokyoNightDay tokyoNightStorm tomorrowNightBlue vscodeDark vscodeLight whiteDark whiteLight
	xcodeDark xcodeLight
`.trim().split(/\s+/);

// Names of their own, which the way the package writes them does not tell.
const SPELLED: [RegExp, string][] = [
	[/^androidstudio/, 'Android Studio'],
	[/^atomone/, 'Atom One'],
	[/^bbedit/, 'BBEdit'],
	[/^github/, 'GitHub'],
	[/^quietlight/, 'Quiet Light'],
	[/^tokyoNight/, 'Tokyo Night'],
	[/^tomorrowNight/, 'Tomorrow Night'],
	[/^vscode/, 'VS Code'],
];

/** gruvboxDark: Gruvbox dark. */
function label(name: string): string {
	const own = SPELLED.find(([start]) => start.test(name));
	const [first, rest] = own ? [own[1], name.replace(own[0], '')] : [name[0].toUpperCase() + /^.([a-z]*)/.exec(name)![1], name.replace(/^.[a-z]*/, '')];
	return first + rest.replace(/[A-Z]/g, (capital) => ` ${capital.toLowerCase()}`);
}

/** What the settings offer: the name of each theme, and how it is shown. */
export const THEME_NAMES: Record<string, string> = {
	'': 'Obsidian (default)',
	...Object.fromEntries(PACKAGE_THEMES.map((name) => [name, label(name)])),
};

const themes = new Map(PACKAGE_THEMES.map((name) => [name, new Lazy(async () => {
	const all = await import('@uiw/codemirror-themes-all') as unknown as Record<string, Extension | undefined>;
	return all[name] ?? obsidianColours;
}, obsidianColours)]));

/** The theme of that name, or the colours of Obsidian when there is none. */
export function themeFor(name: string): Extension | Promise<Extension> {
	return themes.get(name)?.get() ?? obsidianColours;
}
