import { ItemView, Scope } from 'obsidian';
import type { WorkspaceLeaf } from 'obsidian';
import { SYSTEM } from './session';
import type { Session } from './session';

export const TERMINAL_VIEW_TYPE = 'another-notepad-pp-terminal';

export interface TerminalHost {
	/** The terminal for a view that opens: one that was hidden, or a new one. */
	take(): Session;
	/** A view closes: whether the terminal goes with it. */
	left(session: Session): void;
	isToggleKey(evt: KeyboardEvent): boolean;
}

export class TerminalView extends ItemView {
	readonly session: Session;
	private readonly host: TerminalHost;

	constructor(leaf: WorkspaceLeaf, host: TerminalHost) {
		super(leaf);
		this.host = host;
		this.session = host.take();
		this.navigation = false;
		// The keys are for the shell, Ctrl+P and Ctrl+W too, and not for the
		// hotkeys of Obsidian; but those with Cmd on a Mac, where no shell
		// has any, and the one that hides the terminal.
		this.scope = new Scope(this.app.scope);
		this.scope.register(null, null, (evt) => host.isToggleKey(evt) || (SYSTEM === 'mac' && evt.metaKey) ? undefined : true);
	}

	getViewType(): string {
		return TERMINAL_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Terminal';
	}

	override getIcon(): string {
		return 'square-terminal';
	}

	override async onOpen(): Promise<void> {
		this.contentEl.addClass('anpp-terminal-view');
		this.contentEl.append(this.session.el);
		const resized = new ResizeObserver(() => this.session.fit());
		resized.observe(this.contentEl);
		this.register(() => resized.disconnect());
		this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
			if (leaf === this.leaf) this.session.focus();
		}));
		await this.session.open();
		if (this.app.workspace.getActiveViewOfType(TerminalView) === this) this.session.focus();
	}

	override async onClose(): Promise<void> {
		this.session.el.remove();
		this.host.left(this.session);
	}
}
