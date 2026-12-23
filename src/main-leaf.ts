import type { App, WorkspaceLeaf } from 'obsidian';
import { TERMINAL_VIEW_TYPE } from './terminal/view';

/** The tab that one works in: the last one that had the focus among the notes and files, never a terminal. */
export class MainLeaf {
	private readonly app: App;
	private last: WorkspaceLeaf | null = null;

	constructor(app: App) {
		this.app = app;
	}

	/** Another tab has the focus. */
	focused(leaf: WorkspaceLeaf | null): void {
		if (leaf && this.isMain(leaf)) this.last = leaf;
	}

	get(): WorkspaceLeaf | null {
		const { workspace } = this.app;
		const recent = workspace.getMostRecentLeaf(workspace.rootSplit);
		if (recent && this.isMain(recent)) return recent;
		let last: WorkspaceLeaf | null = null, any: WorkspaceLeaf | null = null;
		workspace.iterateRootLeaves((leaf) => {
			if (!this.isMain(leaf)) return;
			any ??= leaf;
			if (leaf === this.last) last = leaf;
		});
		return last ?? any;
	}

	private isMain(leaf: WorkspaceLeaf): boolean {
		return leaf.getRoot() === this.app.workspace.rootSplit && leaf.getViewState().type !== TERMINAL_VIEW_TYPE;
	}
}
