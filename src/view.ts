import { ButtonComponent, Platform, Scope, TextFileView } from 'obsidian';
import type { TFile, WorkspaceLeaf } from 'obsidian';
import { EditorState, Transaction } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { extensionsFor, putLanguage, putSettings, putTheme } from './extensions';
import type { Later } from './extensions';
import { ideFacet } from './ide';
import { languageFor } from './languages';
import { Original, changeBetween, hasBom, isText, withLf } from './text';
import { themeFor } from './themes';
import { MobileToolbar } from './toolbar';
import type { ToolbarHost } from './toolbar';
import type { Ide } from './ide';
import type { Place } from './places';
import type { PluginSettings } from './settings';
import './internals';

export const VIEW_TYPE = 'another-notepad-pp';

/** What an editor asks of the plugin. */
export interface EditorHost extends ToolbarHost {
	readonly settings: PluginSettings;
	readonly ide: Ide;
	/** Makes the font of all the editors bigger by so many pixels, or smaller. */
	zoom(step: number): void;
	/** The cursor or the text of an editor changed. */
	moved(editor: EditorView): void;
}

/** What picks the language of a file: its extension, or its name when it has none (Dockerfile). */
function languageKey(file: TFile | null): string {
	if (!file) return '';
	return file.extension || file.name;
}

/**
 * Gives a key to the shortcuts of the editor (or of its find and replace bar)
 * before Obsidian's hotkeys see it, which take it out of the page: Obsidian
 * binds Mod+F and Mod+D, among others. Only keys with Ctrl, Alt or Cmd, and the
 * function keys: the others are left to CodeMirror's own handling, which knows
 * how the keyboards of phones send Enter and Backspace. Returns false for a key
 * taken, and nothing for one that goes on to Obsidian.
 */
function giveKey(editor: EditorView, evt: KeyboardEvent): false | undefined {
	if (evt.isComposing || !(evt.ctrlKey || evt.metaKey || evt.altKey || /^F\d+$/.test(evt.key))) return undefined;
	const target = evt.target as Node | null;
	const scope = editor.contentDOM.contains(target) ? 'editor' : editor.dom.contains(target) ? 'search-panel' : null;
	return scope && runScopeHandlers(editor, evt, scope) ? false : undefined;
}

/** Keeps an event from everything else that would do something with it. */
function taken(evt: Event): void {
	evt.preventDefault();
	evt.stopPropagation();
}

/** A tab with a file in the editor. */
export class CodeView extends TextFileView {
	private readonly host: EditorHost;
	private editor: EditorView | null = null;
	// On a phone or a tablet.
	private toolbar: MobileToolbar | null = null;
	// Set while the open file is not UTF-8 text, which is not shown.
	private notText: HTMLElement | null = null;
	// The file whose text the editor holds, the only one that is saved: not one
	// that is not text, nor one that is still being read.
	private held: TFile | null = null;
	private original = new Original(false);
	// A change that came from outside (Transaction.remote) needs no save.
	private readonly saveEdits = EditorView.updateListener.of(({ docChanged, transactions }) => {
		if (docChanged && transactions.some((tr) => tr.docChanged && !tr.annotation(Transaction.remote))) this.requestSave();
	});
	private readonly tellMoves = EditorView.updateListener.of(({ view, docChanged, selectionSet, focusChanged }) => {
		if (docChanged || selectionSet || focusChanged) this.host.moved(view);
	});

	constructor(leaf: WorkspaceLeaf, host: EditorHost) {
		super(leaf);
		this.host = host;
		// Keys of its own, before those of the app (see giveKey).
		this.scope = new Scope(this.app.scope);
	}

	getViewType(): string { return VIEW_TYPE; }

	override getIcon(): string { return 'file-code'; }

	/** What the tab says: the extension too, as a.ts and a.js may be open side by side. */
	override getDisplayText(): string {
		return this.file ? this.file.name : 'Code';
	}

	/** Obsidian puts what the tab says into the title over the editor, too. But a title that is changed there gets the extension once more, so it is shown without. */
	override async loadFile(file: TFile | null): Promise<unknown> {
		const loaded = await super.loadFile(file);
		if (this.file) this.titleEl?.setText(this.file.basename);
		return loaded;
	}

	override async onOpen(): Promise<void> {
		await super.onOpen();
		this.contentEl.addClass('anpp-view');
		const editor = (this.editor = new EditorView({ parent: this.contentEl }));
		this.show('', '');
		if (Platform.isMobile) this.toolbar = this.addChild(new MobileToolbar(this.contentEl, editor, this.host));

		this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
			if (leaf === this.leaf) editor.focus();
			// The file explorer makes itself the active tab when it reveals a
			// file, a frame later, and leaves the focus where it is: what one
			// types still comes here, but the shortcuts went to Obsidian's
			// hotkeys (Ctrl+B to bold). The tab with the focus is the active one.
			else if (editor.dom.contains(editor.dom.ownerDocument.activeElement)) this.app.workspace.setActiveLeaf(this.leaf, { focus: false });
		}));
		this.scope!.register(null, null, (evt) => giveKey(editor, evt));
		// Before CodeMirror moves the cursor there.
		this.registerDomEvent(editor.dom, 'mousedown', (evt) => {
			if (evt.button !== 0 || evt.altKey || evt.shiftKey || !(Platform.isMacOS ? evt.metaKey : evt.ctrlKey) || !editor.contentDOM.contains(evt.target as Node)) return;
			const at = editor.posAtCoords({ x: evt.clientX, y: evt.clientY });
			if (at === null) return;
			taken(evt);
			editor.dispatch({ selection: { anchor: at } });
			this.host.ide.goToDefinition(editor);
		}, { capture: true });
		// Before the app zooms the whole window, or the editor scrolls. Not passive, as such a listener cannot stop that.
		this.registerDomEvent(this.contentEl, 'wheel', (evt) => {
			if (!(evt.ctrlKey || evt.metaKey) || evt.deltaY === 0) return;
			taken(evt);
			this.host.zoom(evt.deltaY < 0 ? 1 : -1);
		}, { capture: true, passive: false });
	}

	override async onClose(): Promise<void> {
		// This saves what is not saved yet, out of the editor.
		await super.onClose();
		this.editor?.destroy();
		this.editor = null;
	}

	/** Takes over what the host has by now: its settings, and the keyboard of the screen. */
	refresh(): void {
		if (!this.editor) return;
		putSettings(this.editor, this.host.settings);
		this.useTheme();
		this.toolbar?.update();
	}

	focus(): void {
		this.editor?.focus();
	}

	/** Whether an editor is the one of this view. */
	holds(editor: EditorView): boolean {
		return editor === this.editor;
	}

	/** Where the cursor is. */
	place(): Place | null {
		if (!this.editor || !this.file) return null;
		const { state } = this.editor;
		const line = state.doc.lineAt(state.selection.main.head);
		return { path: this.file.path, line: line.number - 1, column: state.selection.main.head - line.from };
	}

	/** Puts the cursor at a line and a column, from 0, or as near as the file has them, in the middle of the view. */
	goTo(line: number, column: number): void {
		if (!this.editor || this.notText) return;
		const { doc } = this.editor.state;
		const { from, to } = doc.line(Math.max(1, Math.min(doc.lines, line + 1)));
		const at = Math.min(to, from + column);
		this.editor.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) });
		this.editor.focus();
	}

	/** Whoever opens a file here may name a line, and a column, from 0, as Obsidian itself does for a note. */
	override setEphemeralState(state: unknown): void {
		super.setEphemeralState(state);
		const { line, column } = (state ?? {}) as { line?: unknown; column?: unknown };
		if (typeof line === 'number') this.goTo(line, typeof column === 'number' ? column : 0);
	}

	override async onLoadFile(file: TFile): Promise<void> {
		this.held = null;
		this.notText?.remove();
		this.notText = null;
		this.contentEl.removeClass('is-not-text');
		const bytes = new Uint8Array(await this.app.vault.readBinary(file));
		// Another file may have come into the tab while this one was read.
		if (file !== this.file) return;
		if (!isText(bytes)) {
			this.showNotText(file);
			return;
		}
		this.original = new Original(hasBom(bytes));
		await super.onLoadFile(file);
	}

	// Saving writes what the editor holds into the open file, whatever that is:
	// a tab closed while its next file was still read would leave that one empty.
	override async save(clear?: boolean): Promise<void> {
		if (this.held === this.file) await super.save(clear);
	}

	override async onRename(file: TFile): Promise<void> {
		await super.onRename(file);
		// Another extension may be another language.
		if (file === this.file) this.useLanguage();
	}

	/** An empty tab comes in place of this one, and Obsidian leaves the name and the icon of the file on it. */
	override async onDelete(file: TFile): Promise<void> {
		const { leaf } = this;
		await super.onDelete(file);
		if (leaf.view !== this) leaf.updateHeader?.();
	}

	getViewData(): string {
		return this.editor ? this.original.write(this.editor.state.doc) : '';
	}

	setViewData(data: string, clear: boolean): void {
		if (!this.editor || this.notText) return;
		const text = this.original.read(data);
		if (clear) this.show(text, languageKey(this.file));
		else {
			this.takeIn(withLf(text));
			void this.lookAgain();
		}
		this.original.shownAs(this.editor.state.doc);
		this.held = this.file;
	}

	/** Another program wrote the open file: it may be no text any more, or have got or lost its byte order mark, which the text that Obsidian reads does not tell. */
	private async lookAgain(): Promise<void> {
		const { file, original } = this;
		if (!file) return;
		const bytes = new Uint8Array(await this.app.vault.readBinary(file));
		if (original !== this.original) return;
		if (isText(bytes)) original.bom = hasBom(bytes);
		else this.showNotText(file);
	}

	clear(): void {
		this.original = new Original(false);
		this.show('', '');
	}

	/** Shows a text in a new state of the editor, which keeps its view: one editor per tab, whatever files come into it. */
	private show(text: string, key: string): void {
		const { settings } = this.host;
		this.editor?.setState(EditorState.create({
			doc: text,
			extensions: [extensionsFor(settings, languageFor(key), themeFor(settings.theme)), this.saveEdits, this.tellMoves, ideFacet.of(this.host.ide)],
		}));
		this.useLanguage();
		this.useTheme();
		// A new state is no update, which the listeners would hear of.
		if (this.editor) this.host.moved(this.editor);
	}

	/** Takes in a change from outside: only what changed, so that the cursor stays by its text, and out of the history, so that undo does not take back another's change. */
	private takeIn(text: string): void {
		const change = this.editor && changeBetween(this.editor.state.doc.toString(), text);
		if (change) this.editor?.dispatch({ changes: change, annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] });
	}

	private useLanguage(): void {
		const key = languageKey(this.file);
		this.use(languageFor(key), putLanguage, () => languageKey(this.file) === key);
	}

	private useTheme(): void {
		const { theme } = this.host.settings;
		this.use(themeFor(theme), putTheme, () => this.host.settings.theme === theme);
	}

	/**
	 * Puts something into the editor once it is made, if it is still wanted
	 * then. Promises of what is in main.js already come true before the page
	 * is drawn again, so the editor is not seen without it.
	 */
	private use(made: Later, put: (editor: EditorView, extension: Extension) => void, wanted: () => boolean): void {
		if (!(made instanceof Promise)) {
			if (this.editor) put(this.editor, made);
			return;
		}
		void made.then((extension) => {
			if (this.editor && wanted()) put(this.editor, extension);
		});
	}

	private showNotText(file: TFile): void {
		this.held = null;
		this.clear();
		// A class and not the style of the element: CodeMirror shows its
		// editor with display: flex !important.
		this.contentEl.addClass('is-not-text');
		this.notText = this.contentEl.createDiv({ cls: 'anpp-not-text' });
		this.notText.createEl('p', { text: `${file.name} is not UTF-8 text, so it is not shown here, and nothing in it changes.` });
		if (this.app.openWithDefaultApp) {
			new ButtonComponent(this.notText)
				.setButtonText('Open in another app')
				.setCta()
				.onClick(() => { this.app.openWithDefaultApp?.(file.path); });
		}
	}
}
