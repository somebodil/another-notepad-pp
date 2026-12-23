import { Platform, PluginSettingTab } from 'obsidian';
import type { App, Plugin, SettingDefinition, SettingDefinitionItem } from 'obsidian';
import { DEFAULT_SETTINGS, FONT_SIZE } from './settings';
import type { PluginSettings } from './settings';
import { shortcutsPage } from './shortcuts-settings';
import { DEFAULT_SHELLS } from './terminal/terminals';
import { THEME_NAMES } from './themes';
import { toolbarPage } from './toolbar-settings';

/** The plugin, as far as the settings tab needs it. */
interface SettingsOwner extends Plugin {
	readonly settings: PluginSettings;
	changeSettings(changed: Partial<PluginSettings>): Promise<void>;
}

/** The keys whose setting is of a type. */
type KeyOf<T> = { [K in keyof PluginSettings]: PluginSettings[K] extends T ? K : never }[keyof PluginSettings];

const group = (heading: string, ...items: SettingDefinitionItem[]): SettingDefinitionItem => ({ type: 'group', heading, items: items as SettingDefinition[] });

const toggle = (key: KeyOf<boolean>, name: string, desc: string): SettingDefinition => ({
	name, desc, control: { type: 'toggle', key, defaultValue: DEFAULT_SETTINGS[key] },
});

const choice = (key: KeyOf<string | number>, name: string, desc: string, options: Record<string, string>): SettingDefinition => ({
	name, desc, control: { type: 'dropdown', key, defaultValue: String(DEFAULT_SETTINGS[key]), options },
});

const text = (key: KeyOf<string>, name: string, desc: string, placeholder: string): SettingDefinition => ({
	name, desc, control: { type: 'text', key, defaultValue: DEFAULT_SETTINGS[key], placeholder },
});

/** A text of several lines. */
const lines = (key: string, name: string, desc: string, defaultValue: string, placeholder: string, rows: number): SettingDefinition => ({
	name, desc, control: { type: 'textarea', key, defaultValue, placeholder, rows },
});

const shell = (key: KeyOf<string>, system: string, original: string): SettingDefinition =>
	text(key, `Shell on ${system}`, `The command line that a new terminal starts on ${system}. Empty for ${original}.`, original);

const FILES = group('Files',
	lines('extensions', 'File extensions', 'Files with these extensions always open here. Separate them with commas. A new file gets the first one, if you choose no other. Turn the plugin off and on after a change.', DEFAULT_SETTINGS.extensions.join(', '), 'ts, py, sh', 3),
	toggle('openOthers', 'Open every other file here', 'Open in this editor every file that neither Obsidian nor another plugin opens, instead of handing it to another app. Archives, office documents and programs still go to another app. A file that turns out not to be text is not shown: a button hands it to another app. The file explorer shows such files only with "Detect all file extensions" on, in Settings, Files and links.'),
	{
		name: 'Default folder',
		desc: 'Where the command "Create code file" puts a file. Empty for the root of the vault.',
		control: { type: 'folder', key: 'defaultFolder', defaultValue: DEFAULT_SETTINGS.defaultFolder, placeholder: 'Root of the vault', includeRoot: true },
	},
);

const LOOK = group('Look',
	choice('theme', 'Syntax theme', 'The colors of code. Those of Obsidian go with your theme, light and dark.', THEME_NAMES),
	{
		name: 'Font size',
		desc: `In pixels, from ${FONT_SIZE.min} to ${FONT_SIZE.max}. Ctrl or Cmd and the wheel of the mouse change it in the editor.`,
		control: { type: 'slider', key: 'fontSize', defaultValue: DEFAULT_SETTINGS.fontSize, step: 1, ...FONT_SIZE },
	},
	text('fontFamily', 'Font', 'One font of your device or several, separated by commas: the first one that is there is taken. Empty for the monospace font of Obsidian.', 'JetBrains Mono, monospace'),
	toggle('lineNumbers', 'Line numbers', 'Number the lines, on their left.'),
	toggle('codeFolding', 'Code folding', 'An arrow beside a block closes it and opens it again.'),
	toggle('indentGuides', 'Indent guides', 'A thin line down each level of indentation.'),
	toggle('wordWrap', 'Word wrap', 'A line that is too long goes on below, instead of off the side.'),
);

const TERMINAL = group('Terminal',
	shell('shellMac', 'macOS', DEFAULT_SHELLS.mac),
	shell('shellWindows', 'Windows', DEFAULT_SHELLS.windows),
	shell('shellLinux', 'Linux', DEFAULT_SHELLS.linux),
	choice('terminalFolder', 'Folder of a new terminal', 'Where the shell starts.', { vault: 'The vault', file: 'The folder of the open file' }),
	lines('runCommands', 'Commands that run a file', 'A line for each language: its extensions, a colon, and the command that "Run the file in the terminal" types, with {file} in place of the path.', DEFAULT_SETTINGS.runCommands, 'py: python3 {file}', 9),
);

export class SettingsPage extends PluginSettingTab {
	private readonly owner: SettingsOwner;

	constructor(app: App, owner: SettingsOwner) {
		super(app, owner);
		this.owner = owner;
	}

	// The list of extensions and the tab size are text in their controls.
	override getControlValue(key: string): unknown {
		const { settings } = this.owner;
		switch (key) {
			case 'extensions': return settings.extensions.join(', ');
			case 'tabSize': return String(settings.tabSize);
			default: return settings[key as keyof PluginSettings];
		}
	}

	override setControlValue(key: string, value: unknown): Promise<void> {
		switch (key) {
			case 'extensions': return this.owner.changeSettings({
				extensions: (value as string).split(',').map((extension) => extension.trim().replace(/^\./, '')).filter(Boolean),
			});
			case 'tabSize': return this.owner.changeSettings({ tabSize: Number(value) });
			default: return this.owner.changeSettings({ [key]: value });
		}
	}

	override getSettingDefinitions(): SettingDefinitionItem[] {
		const { app, owner } = this;
		const { settings } = owner;
		// A page shows a change at once, and not when it is saved: the next change is made to what it shows.
		const change = (changed: Partial<PluginSettings>) => {
			void owner.changeSettings(changed);
			this.update();
		};
		const typing = group('Typing',
			choice('tabSize', 'Tab size', 'How many spaces Tab indents by.', { 2: '2', 4: '4' }),
			shortcutsPage({ app, shortcuts: settings.shortcuts, change: (shortcuts) => change({ shortcuts }) }),
		);
		const touch = group('Phone and tablet',
			toggle('mobileToolbar', 'Toolbar above the keyboard', 'While you type, show a row of keys above the keyboard: indent, arrows, undo and redo, the symbols of code, and others that you choose. Hold an arrow to move on.'),
			toolbarPage({
				app,
				keys: settings.toolbarKeys,
				visible: () => owner.settings.mobileToolbar,
				change: (toolbarKeys) => change({ toolbarKeys }),
			}),
		);
		return [FILES, LOOK, typing, ...(Platform.isDesktop ? [TERMINAL] : []), touch];
	}
}
