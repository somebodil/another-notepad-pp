import { readShortcuts } from './shortcuts.ts';
import type { Shortcuts } from './shortcuts.ts';
import { DEFAULT_TOOLBAR, readToolbar } from './toolbar-keys.ts';
import type { ToolbarItem } from './toolbar-keys.ts';

/** What the settings file holds. The names stay as they are: people have files with them. */
export interface PluginSettings {
	// Which files open here, and where a new one goes.
	extensions: string[];
	openOthers: boolean;
	defaultFolder: string;

	// How the editor looks. An empty font or theme is the one of Obsidian.
	theme: string;
	fontFamily: string;
	fontSize: number;
	lineNumbers: boolean;
	codeFolding: boolean;
	indentGuides: boolean;
	wordWrap: boolean;

	// How it is typed in.
	tabSize: number;
	shortcuts: Shortcuts;
	mobileToolbar: boolean;
	toolbarKeys: ToolbarItem[];
}

export const DEFAULT_SETTINGS: PluginSettings = {
	// The first one is what a new file gets.
	extensions: 'ts js json html css xml yaml toml py rb php lua sh sql c cpp go java rs'.split(' '),
	openOthers: true,
	defaultFolder: '',

	theme: '',
	fontFamily: '',
	fontSize: 14,
	lineNumbers: true,
	codeFolding: true,
	indentGuides: false,
	wordWrap: false,

	tabSize: 4,
	shortcuts: {},
	mobileToolbar: true,
	toolbarKeys: DEFAULT_TOOLBAR,
};

/** The settings out of the settings file, which may be missing or come from an older version. */
export function readSettings(saved: unknown): PluginSettings {
	const known = (saved ?? {}) as Partial<PluginSettings>;
	return { ...DEFAULT_SETTINGS, ...known, toolbarKeys: readToolbar(known.toolbarKeys), shortcuts: readShortcuts(known.shortcuts) };
}

export const FONT_SIZE = { min: 5, max: 30 };
