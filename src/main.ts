import { MarkdownView, Notice, Platform, Plugin, TFile, debounce } from 'obsidian';
import type { TAbstractFile, WorkspaceLeaf } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import { APPLE } from './extensions';
import { NewFileDialog, RenameDialog } from './file-dialogs';
import { FileTypes } from './file-types';
import type { Ide } from './ide';
import { ScreenKeyboard } from './keyboard';
import { MainLeaf } from './main-leaf';
import { Navigator } from './navigator';
import { NOT_TEXT, openOthersIn } from './others';
import type { Place } from './places';
import { DEFAULT_SETTINGS, FONT_SIZE, readSettings } from './settings';
import type { PluginSettings } from './settings';
import { SettingsPage } from './settings-tab';
import { isKeyOf } from './shortcuts';
import { Terminals } from './terminal/terminals';
import { TERMINAL_VIEW_TYPE, TerminalView } from './terminal/view';
import { CodeView, VIEW_TYPE } from './view';
import type { EditorHost } from './view';

/** That there was something to do, which goes on by itself. */
function done(doing: Promise<void> | void): true {
	void doing;
	return true;
}

export default class NotepadPPPlugin extends Plugin implements EditorHost {
	override settings = DEFAULT_SETTINGS;
	private readonly fileTypes = new FileTypes(this, VIEW_TYPE, () => this.settings.extensions);
	private keyboard: ScreenKeyboard | null = null;
	private readonly main = new MainLeaf(this.app);
	private readonly navigator = new Navigator(this.app, this.main);
	// Only on a computer.
	private terminals: Terminals | null = null;
	// The line and the column of the cursor, in the status bar of a computer.
	private cursor: HTMLElement | null = null;
	readonly ide: Ide = {
		goToDefinition: (editor) => done(this.navigator.goToDefinition(editor)),
		findUsages: (editor) => done(this.navigator.findUsages(editor)),
		showStructure: (editor) => done(this.navigator.showStructure(editor)),
		goBack: () => this.navigator.back(),
		goForward: () => this.navigator.forward(),
		toggleTerminal: () => this.terminals !== null && done(this.terminals.toggle()),
		runFile: () => this.terminals !== null && done(this.runFile(this.terminals)),
	};
	// Zooming with the wheel changes the font size at every step; the
	// settings file is written once it stops.
	private readonly saveSoon = debounce(() => void this.saveData(this.settings), 1000, true);

	override async onload(): Promise<void> {
		this.settings = readSettings(await this.loadData());
		this.register(() => this.saveSoon.run());
		if (Platform.isMobile) this.keyboard = this.addChild(new ScreenKeyboard(() => this.refreshEditors()));

		this.openFiles();
		const { vault, workspace } = this.app;
		this.registerEvent(vault.on('rename', (file, from) => this.navigator.renamed(file, from)));
		this.registerEvent(workspace.on('active-leaf-change', (leaf) => this.main.focused(leaf)));
		if (Platform.isDesktop) {
			this.addTerminal();
			this.addCursorStatus();
		}
		this.addFileActions();
		this.addSettingTab(new SettingsPage(this.app, this));
	}

	/** Obsidian calls this when sync or another program has written the settings file. */
	override async onExternalSettingsChange(): Promise<void> {
		this.settings = readSettings(await this.loadData());
		this.refreshEditors();
	}

	/** Takes over changed settings, in the open editors at once, and saves them. */
	changeSettings(changed: Partial<PluginSettings>): Promise<void> {
		this.apply(changed);
		return this.saveData(this.settings);
	}

	zoom(step: number): void {
		const fontSize = Math.max(FONT_SIZE.min, Math.min(FONT_SIZE.max, this.settings.fontSize + step));
		if (fontSize === this.settings.fontSize) return;
		this.apply({ fontSize });
		this.saveSoon();
	}

	keyboardUp(): boolean {
		return this.keyboard?.isUp() ?? false;
	}

	moved(editor: EditorView): void {
		if (!this.cursor || !editor.hasFocus) return;
		const { doc, selection } = editor.state;
		const { head, from, to } = selection.main;
		const line = doc.lineAt(head);
		const more = selection.ranges.length > 1 ? ` (${selection.ranges.length} cursors)` : from === to ? '' : ` (${to - from} selected)`;
		this.cursor.setText(`${line.number}:${head - line.from + 1}${more}`);
	}

	isToggleKey(evt: KeyboardEvent): boolean {
		return isKeyOf('terminal', evt, this.settings.shortcuts, APPLE);
	}

	openPlace(place: Place): void {
		void this.navigator.jump(place);
	}

	mainLeaf(): WorkspaceLeaf | null {
		return this.main.get();
	}

	focusEditor(): void {
		const leaf = this.main.get();
		if (!leaf) return;
		this.app.workspace.setActiveLeaf(leaf, { focus: true });
		if (leaf.view instanceof CodeView) leaf.view.focus();
		else if (leaf.view instanceof MarkdownView) leaf.view.editor.focus();
	}

	/** Files open here: those of the settings, and those that nothing else opens. */
	private openFiles(): void {
		this.registerView(VIEW_TYPE, (leaf) => new CodeView(leaf, this));
		this.register(openOthersIn(this.app, VIEW_TYPE,
			(extension) => this.settings.openOthers && !NOT_TEXT.has(extension.toLowerCase())));
		const taken = this.fileTypes.register();
		if (taken.length > 0) {
			new Notice(`${this.manifest.name}: files with these extensions stay with the view that has them: ${taken.join(', ')}`);
		}
	}

	private addTerminal(): void {
		const terminals = this.terminals = this.addChild(new Terminals(this));
		this.registerView(TERMINAL_VIEW_TYPE, (leaf) => new TerminalView(leaf, terminals));
		// Also from a note, and from the terminal itself. An editor of code has
		// taken the key before.
		const key = this.app.scope.register(null, null, (evt) => {
			if (!this.isToggleKey(evt)) return undefined;
			this.ide.toggleTerminal();
			return false;
		});
		this.register(() => this.app.scope.unregister(key));
		this.addCommand({ id: 'toggle-terminal', name: 'Show or hide the terminal', callback: () => void terminals.toggle() });
		this.addCommand({ id: 'new-terminal', name: 'New terminal', callback: () => void terminals.add() });
		this.addCommand({
			id: 'run-file',
			name: 'Run the file in the terminal',
			checkCallback: (asking) => {
				const there = this.main.get()?.view instanceof CodeView;
				if (there && !asking) void this.runFile(terminals);
				return there;
			},
		});
	}

	private addCursorStatus(): void {
		const cursor = this.cursor = this.addStatusBarItem();
		this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
			if (!(leaf?.view instanceof CodeView)) cursor.setText('');
		}));
	}

	private async runFile(terminals: Terminals): Promise<void> {
		const view = this.main.get()?.view;
		if (!(view instanceof CodeView) || !view.file) return;
		await view.save();
		if (!await terminals.runFile(view.file)) {
			new Notice(`No command runs a .${view.file.extension} file. Add one in the settings of ${this.manifest.name}, under Terminal.`);
		}
	}

	private apply(changed: Partial<PluginSettings>): void {
		this.settings = { ...this.settings, ...changed };
		this.refreshEditors();
	}

	private refreshEditors(): void {
		for (const { view } of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			// A tab in the background may not be loaded yet.
			if (view instanceof CodeView) view.refresh();
		}
		this.terminals?.refresh();
	}

	/** Making a file and renaming one, for the command palette and for the menu of a file. */
	private addFileActions(): void {
		const create = (near?: TAbstractFile) => new NewFileDialog(this.app, this.settings, near).open();
		const rename = (file: TFile) => new RenameDialog(this.app, file, this.fileTypes, this.manifest.id).open();

		// People may have given these ids a hotkey.
		this.addCommand({ id: 'create-file', name: 'Create code file', callback: () => create() });
		this.addCommand({
			id: 'rename-with-extension',
			name: 'Rename file with extension',
			checkCallback: (asking) => {
				const open = this.app.workspace.getActiveFile();
				if (!asking && open) rename(open);
				return open !== null;
			},
		});
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			menu.addItem((item) => item.setIcon('file-code').setTitle('Create code file here').onClick(() => create(file)));
			if (file instanceof TFile) {
				menu.addItem((item) => item.setIcon('pencil').setTitle('Rename with extension').onClick(() => rename(file)));
			}
		}));
	}
}
