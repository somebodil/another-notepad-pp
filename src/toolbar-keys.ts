// The keys that the toolbar of a phone or a tablet can have (toolbar.ts), and
// how the settings keep them. Nothing here knows Obsidian, so the tests run
// with Node.js alone.
import { EditorView } from '@codemirror/view';
import { COMMANDS, GROUPS } from './commands.ts';

/** A key as the settings keep it: one of the commands with an icon by its id, or text that it types. */
export type ToolbarItem = { action: string } | { text: string };

export interface ToolbarKey {
	name: string;
	// A Lucide icon, or else the name is what the key shows.
	icon?: string;
	run: (view: EditorView) => unknown;
	// Runs again and again while held, as an arrow key of a keyboard.
	repeats?: boolean;
}

// The commands that the toolbar offers, by id: those with an icon, in the order of the settings.
const ACTIONS = new Map([...COMMANDS]
	.filter(([, command]) => command.icon !== undefined)
	.sort(([, a], [, b]) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group)));

// What the keyboard of a phone has only behind one or two more taps, or not at all.
const SYMBOLS = ['{', '}', '(', ')', '[', ']', '<', '>', '=', '"', "'", '`', ';', ':', '/', '\\', '|', '&', '!', '?', '#', '$', '_', '-', '+', '*', '%', '~', '^', '@'];

const actions = (...ids: string[]): ToolbarItem[] => ids.map((action) => ({ action }));
const texts = SYMBOLS.map((text): ToolbarItem => ({ text }));

/** The toolbar until it is changed in the settings. */
export const DEFAULT_TOOLBAR: ToolbarItem[] = [
	...actions('indent', 'unindent', 'left', 'right', 'up', 'down', 'undo', 'redo'),
	...texts,
	...actions('comment', 'search'),
];

export function sameItem(a: ToolbarItem, b: ToolbarItem): boolean {
	return 'action' in a ? 'action' in b && a.action === b.action : 'text' in b && a.text === b.text;
}

/** The actions and the symbols that are not on the toolbar yet. */
export function itemsToAdd(toolbar: ToolbarItem[]): ToolbarItem[] {
	return [...actions(...ACTIONS.keys()), ...texts].filter((item) => !toolbar.some((there) => sameItem(there, item)));
}

/** Whether a toolbar is the one that the plugin comes with. */
export function isDefaultToolbar(toolbar: ToolbarItem[]): boolean {
	return toolbar.length === DEFAULT_TOOLBAR.length && toolbar.every((item, i) => sameItem(item, DEFAULT_TOOLBAR[i]));
}

function readItem(saved: unknown): ToolbarItem | null {
	const { action, text } = (saved ?? {}) as Partial<Record<'action' | 'text', unknown>>;
	if (typeof action === 'string') return { action };
	return typeof text === 'string' && text !== '' ? { text } : null;
}

/** The toolbar out of the settings file, without what is no key and what comes twice. */
export function readToolbar(saved: unknown): ToolbarItem[] {
	if (!Array.isArray(saved)) return DEFAULT_TOOLBAR;
	const toolbar: ToolbarItem[] = [];
	for (const item of saved.map(readItem)) {
		if (item && !toolbar.some((there) => sameItem(there, item))) toolbar.push(item);
	}
	return toolbar;
}

/** Puts in text as the keyboard would, so that a bracket still gets its closing one. */
export function typeText(view: EditorView, text: string): void {
	const { from, to } = view.state.selection.main;
	const insert = () => view.state.update(view.state.replaceSelection(text), { scrollIntoView: true, userEvent: 'input.type' });
	if (view.state.facet(EditorView.inputHandler).some((handler) => handler(view, from, to, text, insert))) return;
	view.dispatch(insert());
}

/** What a key does; null for an action that this version does not know (the settings may come from a newer one). */
export function toolbarKey(item: ToolbarItem): ToolbarKey | null {
	if ('action' in item) return ACTIONS.get(item.action) ?? null;
	return { name: item.text, run: (view) => typeText(view, item.text) };
}
