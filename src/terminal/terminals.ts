// The terminals of the plugin: below the editor at a key, hidden at the same
// one, the shells running on.
import { Component, FileSystemAdapter, TFile, normalizePath } from 'obsidian';
import type { App, WorkspaceLeaf } from 'obsidian';
import type { Place } from '../places';
import type { PluginSettings } from '../settings';
import { runLine, shellWord } from './shell';
import { SYSTEM, Session } from './session';
import type { SessionHost } from './session';
import { TERMINAL_VIEW_TYPE, TerminalView } from './view';
import type { TerminalHost } from './view';
import '../internals';

/** What the terminals ask of the plugin. */
export interface TerminalsHost {
	readonly app: App;
	readonly settings: PluginSettings;
	openPlace(place: Place): void;
	isToggleKey(evt: KeyboardEvent): boolean;
	/** The tab of the note or the file that one works in. */
	mainLeaf(): WorkspaceLeaf | null;
	/** Puts the cursor back into the editor or the note above. */
	focusEditor(): void;
}

// The part of the height that a terminal takes when it opens, in percent.
const HEIGHT = 35;

export class Terminals extends Component implements SessionHost, TerminalHost {
	private readonly host: TerminalsHost;
	private readonly base: string;
	// In the order of their tabs.
	private sessions: Session[] = [];
	private hidden: Session[] = [];
	private hiding = false;

	constructor(host: TerminalsHost) {
		super();
		this.host = host;
		const { adapter } = host.app.vault;
		this.base = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : '/';
	}

	override onload(): void {
		const { workspace } = this.host.app;
		this.registerEvent(workspace.on('quit', () => this.closeAll()));
		// The hidden ones, too.
		this.registerEvent(workspace.on('css-change', () => {
			for (const session of this.sessions) session.useTheme();
		}));
	}

	override onunload(): void {
		this.closeAll();
	}

	get look(): SessionHost['look'] {
		return this.host.settings;
	}

	get command(): string {
		const { shellMac, shellWindows, shellLinux } = this.host.settings;
		return { mac: shellMac, windows: shellWindows, linux: shellLinux }[SYSTEM].trim() || DEFAULT_SHELLS[SYSTEM];
	}

	/** Shows the terminals and goes to them, or hides them when one has the focus. */
	async toggle(): Promise<void> {
		const leaves = this.leaves();
		const focused = leaves.some(({ view }) => view instanceof TerminalView && view.session.hasFocus());
		if (focused) this.hide(leaves);
		else await this.show();
	}

	/** One more terminal, in a tab beside the others. */
	async add(): Promise<void> {
		await this.show(true);
	}

	/** Runs a file in the terminal; false when the settings have no command for its extension. */
	async runFile(file: TFile): Promise<boolean> {
		const path = this.system(`${this.base}/${file.path}`);
		const line = runLine(this.host.settings.runCommands, file.extension || file.name, shellWord(path, this.command));
		if (line === null) return false;
		(await this.show())?.run(line);
		return true;
	}

	/** Takes over changed settings. */
	refresh(): void {
		for (const session of this.sessions) session.useFont();
	}

	take(): Session {
		const session = this.hidden.shift();
		if (session) return session;
		const made = new Session(this, this.folder());
		this.sessions.push(made);
		return made;
	}

	left(session: Session): void {
		if (this.hiding) this.hidden.push(session);
		else this.close(session);
	}

	isToggleKey(evt: KeyboardEvent): boolean {
		return this.host.isToggleKey(evt);
	}

	done(session: Session): void {
		const leaf = this.leaves().find(({ view }) => view instanceof TerminalView && view.session === session);
		const focused = session.hasFocus();
		// Its view closes it.
		if (leaf) leaf.detach();
		else this.close(session);
		if (focused && this.leaves().length === 0) this.host.focusEditor();
	}

	opener(path: string, folder: string, line: number, column: number): (() => void) | null {
		const base = this.plain(this.base), printed = this.plain(path);
		const absolute = /^(?:\/|[A-Za-z]:\/)/.test(printed);
		// Within the folder that the shell is in, or the one it started from.
		for (const candidate of absolute ? [printed] : [`${this.plain(folder)}/${printed}`, `${base}/${printed}`]) {
			const full = withoutDots(candidate);
			if (!full.toLowerCase().startsWith(`${base.toLowerCase()}/`)) continue;
			const file = this.host.app.vault.getAbstractFileByPath(normalizePath(full.slice(base.length + 1)));
			if (file instanceof TFile) return () => this.host.openPlace({ path: file.path, line: line - 1, column: Math.max(0, column - 1) });
		}
		return null;
	}

	private leaves(): WorkspaceLeaf[] {
		return this.host.app.workspace.getLeavesOfType(TERMINAL_VIEW_TYPE);
	}

	/** Shows the terminals, with one more or at least one, and goes to the last. */
	private async show(more = false): Promise<Session | null> {
		const { workspace } = this.host.app;
		let last = this.leaves().pop();
		for (let missing = this.hidden.length + (more ? 1 : 0); missing > 0 || !last; missing--) {
			last = this.leafBeside(last);
			await last.setViewState({ type: TERMINAL_VIEW_TYPE, active: true });
		}
		await workspace.revealLeaf(last);
		workspace.setActiveLeaf(last, { focus: true });
		if (!(last.view instanceof TerminalView)) return null;
		last.view.session.focus();
		return last.view.session;
	}

	/** A tab for a terminal: beside another one, or the first below what one works in. */
	private leafBeside(terminal: WorkspaceLeaf | undefined): WorkspaceLeaf {
		const { workspace } = this.host.app;
		if (terminal) {
			workspace.setActiveLeaf(terminal, { focus: false });
			return workspace.getLeaf('tab');
		}
		const leaf = workspace.createLeafBySplit(this.host.mainLeaf() ?? workspace.getLeaf(true), 'horizontal');
		leaf.parent.setDimension?.(HEIGHT);
		return leaf;
	}

	private hide(leaves: WorkspaceLeaf[]): void {
		this.hiding = true;
		try {
			for (const leaf of leaves) leaf.detach();
		} finally {
			this.hiding = false;
		}
		this.host.focusEditor();
	}

	private close(session: Session): void {
		this.sessions = this.sessions.filter((other) => other !== session);
		this.hidden = this.hidden.filter((other) => other !== session);
		session.close();
	}

	private closeAll(): void {
		for (const session of [...this.sessions]) this.close(session);
	}

	private folder(): string {
		const file = this.host.settings.terminalFolder === 'file' ? this.host.app.workspace.getActiveFile() : null;
		const folder = file?.parent?.path;
		return this.system(folder && folder !== '/' ? `${this.base}/${folder}` : this.base);
	}

	/** A path as the system writes it. */
	private system(path: string): string {
		return SYSTEM === 'windows' ? path.replace(/\//g, '\\') : path;
	}

	/** A path with /, and a drive as Git Bash writes it (/c/x) as Windows does. */
	private plain(path: string): string {
		if (SYSTEM !== 'windows') return path;
		return path.replace(/\\/g, '/').replace(/^\/([A-Za-z])(?=\/)/, '$1:').replace(/^\/([A-Za-z]:)/, '$1');
	}
}

export const DEFAULT_SHELLS = { mac: 'bash -l', windows: 'powershell.exe -NoLogo', linux: 'bash' };

/** A path without its . and .. */
function withoutDots(path: string): string {
	const parts: string[] = [];
	for (const part of path.split('/')) {
		if (part === '..') parts.pop();
		else if (part !== '.') parts.push(part);
	}
	return parts.join('/');
}
