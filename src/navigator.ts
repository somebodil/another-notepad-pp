// From one file to another: the definition of a symbol, its usages, the
// structure of a file, and the way back. Nothing is indexed: the files are
// read when one asks, which for some thousands of them is quick enough, and
// nothing runs while one types.
import { Notice, SuggestModal, TFile } from 'obsidian';
import type { App, WorkspaceLeaf } from 'obsidian';
import type { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { symbolAt } from './ide';
import type { Symbol } from './ide';
import type { MainLeaf } from './main-leaf';
import { Places } from './places';
import type { Place } from './places';
import { definitionFor, definitionsIn, occurrencesOf, sharedFolders, structureOf } from './symbols';
import { CodeView, VIEW_TYPE } from './view';
import './internals';

/** A place to choose, with its line. */
interface Hit extends Place {
	text: string;
	// Where the name stands in `text`, to mark it.
	at: number;
	length: number;
	depth?: number;
}

// Larger files are data. Their folders hold what others wrote.
const LARGEST = 1024 * 1024;
const NOT_OURS = /(?:^|\/)(?:node_modules|bower_components|\.?venv|__pycache__|site-packages|dist|build|target|vendor)\//;
const AT_ONCE = 32;
const MOST_USAGES = 1000;

class PlacesModal extends SuggestModal<Hit> {
	private readonly hits: Hit[];
	private readonly go: (hit: Hit) => void;
	private readonly showPath: boolean;

	constructor(app: App, title: string, hits: Hit[], showPath: boolean, go: (hit: Hit) => void) {
		super(app);
		this.hits = hits;
		this.go = go;
		this.showPath = showPath;
		this.limit = MOST_USAGES;
		this.emptyStateText = 'Nothing found.';
		this.setPlaceholder(title);
	}

	getSuggestions(query: string): Hit[] {
		const words = query.toLowerCase().split(/\s+/).filter(Boolean);
		return this.hits.filter(({ path, text }) => {
			const all = `${this.showPath ? path : ''} ${text}`.toLowerCase();
			return words.every((word) => all.includes(word));
		});
	}

	renderSuggestion(hit: Hit, el: HTMLElement): void {
		el.addClass('anpp-place');
		const line = el.createDiv({ cls: 'anpp-place-text' });
		// Within the structure of a file, what is inside of what.
		if (hit.depth) line.setCssProps({ '--anpp-depth': String(hit.depth) });
		// The start of a long line may be far from the name.
		const start = Math.max(0, hit.at - 60);
		line.appendText((start > 0 ? '…' : '') + hit.text.slice(start, hit.at));
		line.createSpan({ cls: 'suggestion-highlight', text: hit.text.slice(hit.at, hit.at + hit.length) });
		line.appendText(hit.text.slice(hit.at + hit.length, hit.at + 200));
		el.createDiv({ cls: 'anpp-place-where', text: this.showPath ? `${hit.path}:${hit.line + 1}` : String(hit.line + 1) });
	}

	onChooseSuggestion(hit: Hit): void {
		this.go(hit);
	}
}

export class Navigator {
	private readonly app: App;
	private readonly main: MainLeaf;
	private readonly places = new Places();

	constructor(app: App, main: MainLeaf) {
		this.app = app;
		this.main = main;
	}

	renamed(file: { path: string }, from: string): void {
		this.places.renamed(from, file.path);
	}

	/** Goes to the definition of the symbol under the cursor; on it already, shows the usages. */
	async goToDefinition(editor: EditorView): Promise<void> {
		const symbol = symbolAt(editor.state), file = this.fileOf(editor);
		if (!symbol || !file) return;
		const { doc } = editor.state;
		const line = doc.lineAt(symbol.from);
		const own = definitionFor(symbol.name, doc.toString(), line.number - 1);
		if (own) {
			const there = own.line === line.number - 1 && own.column === symbol.from - line.from;
			await (there ? this.findUsages(editor) : this.jump({ path: file.path, line: own.line, column: own.column }));
			return;
		}
		const hits: Hit[] = [];
		await this.readOthers(symbol.name, file, ({ path }, content) => {
			for (const { name, line, column, text } of definitionsIn(content)) {
				if (name === symbol.name) hits.push(hit(path, line, column, text, name.length));
			}
		});
		// The files of its own kind, if it is defined in any.
		const alike = hits.filter(({ path }) => path.endsWith(`.${file.extension}`));
		const found = alike.length > 0 ? alike : hits;
		if (found.length === 1) await this.jump(found[0]);
		else if (found.length > 1) this.choose(`Definitions of ${symbol.name}`, found, true);
		else await this.toFirst(symbol, doc, file);
	}

	async findUsages(editor: EditorView): Promise<void> {
		const symbol = symbolAt(editor.state), file = this.fileOf(editor);
		if (!symbol || !file) return;
		const { name } = symbol;
		const hits: Hit[] = [];
		let count = 0;
		const take = ({ path }: TFile, content: string) => {
			const places = occurrencesOf(name, content);
			const shown = places.slice(0, Math.max(0, MOST_USAGES - count));
			count += places.length;
			let line = 0, start = 0;
			for (const at of shown) {
				let end = content.indexOf('\n', start);
				while (end >= 0 && end < at) {
					line++;
					start = end + 1;
					end = content.indexOf('\n', start);
				}
				hits.push(hit(path, line, at - start, content.slice(start, end < 0 ? undefined : end), name.length));
			}
		};
		// Of the open file what the editor holds, saved or not.
		take(file, editor.state.doc.toString());
		await this.readOthers(name, file, take);
		this.choose(`Usages of ${name}: ${count > MOST_USAGES ? `the first ${MOST_USAGES} of ${count}` : count}`, hits, true);
	}

	showStructure(editor: EditorView): void {
		const file = this.fileOf(editor);
		if (!file) return;
		const structure = structureOf(editor.state.doc.toString());
		// The depth by the indents that are there, whatever their size.
		const indents: number[] = [];
		const hits = structure.map(({ line, column, text, name, indent }) => {
			while (indents.length > 0 && indents[indents.length - 1] >= indent) indents.pop();
			indents.push(indent);
			return { ...hit(file.path, line, column, text, name.length), depth: indents.length - 1 };
		});
		this.choose(`Structure of ${file.name}`, hits, false);
	}

	back(): boolean {
		return this.step(this.places.back(this.here()));
	}

	forward(): boolean {
		return this.step(this.places.forward(this.here()));
	}

	/** Goes to a place, and remembers the one it leaves. */
	async jump(place: Place): Promise<void> {
		const here = this.here();
		if (here) this.places.leave(here);
		await this.open(place);
	}

	private step(place: Place | null): boolean {
		if (!place) return false;
		void this.open(place);
		return true;
	}

	private async open({ path, line, column }: Place): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) {
			new Notice(`${path} is not there any more.`);
			return;
		}
		const { workspace } = this.app;
		// By its state, as a tab in the background may not be loaded yet.
		const holds = (leaf: WorkspaceLeaf) => {
			const { type, state } = leaf.getViewState();
			return type === VIEW_TYPE && state?.file === path;
		};
		const recent = this.main.get();
		let leaf = recent && holds(recent) ? recent : workspace.getLeavesOfType(VIEW_TYPE).find(holds);
		if (leaf) await workspace.revealLeaf(leaf);
		else {
			// Beside the code, not in the terminal that may have asked.
			if (recent && workspace.getMostRecentLeaf() !== recent) workspace.setActiveLeaf(recent, { focus: false });
			leaf = workspace.getLeaf('tab');
			await leaf.openFile(file);
		}
		workspace.setActiveLeaf(leaf, { focus: true });
		if (leaf.view instanceof CodeView) leaf.view.goTo(line, column);
	}

	private here(): Place | null {
		const view = this.main.get()?.view;
		return view instanceof CodeView ? view.place() : null;
	}

	private fileOf(editor: EditorView): TFile | null {
		for (const { view } of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			if (view instanceof CodeView && view.holds(editor)) return view.file;
		}
		return null;
	}

	/** Where nothing looks like its definition, as with a parameter, the first mention in the file is the likeliest. */
	private async toFirst(symbol: Symbol, doc: Text, file: TFile): Promise<void> {
		const [first] = occurrencesOf(symbol.name, doc.toString());
		if (first === undefined || first === symbol.from) {
			new Notice(`No definition of ${symbol.name} found.`);
			return;
		}
		const line = doc.lineAt(first);
		await this.jump({ path: file.path, line: line.number - 1, column: first - line.from });
	}

	private choose(title: string, hits: Hit[], showPath: boolean): void {
		new PlacesModal(this.app, title, hits, showPath, (hit) => void this.jump(hit)).open();
	}

	/** Gives the text of each other file of this editor that has a name in it, its line breaks as \n, from the nearest folder on. */
	private async readOthers(name: string, open: TFile, take: (file: TFile, content: string) => void): Promise<void> {
		const { vault, viewRegistry } = this.app;
		// A file of a folder such as build/ looks around in there, too.
		const within = NOT_OURS.exec(open.path);
		const root = within && open.path.slice(0, within.index + within[0].length);
		const files = vault.getFiles()
			.filter((file) => file !== open && file.stat.size <= LARGEST
				&& (!viewRegistry || viewRegistry.getTypeByExtension(file.extension) === VIEW_TYPE)
				&& (!NOT_OURS.test(file.path) || (root !== null && file.path.startsWith(root))))
			.map((file) => ({ file, near: sharedFolders(file.path, open.path) }))
			.sort((a, b) => b.near - a.near || a.file.path.localeCompare(b.file.path));
		for (let i = 0; i < files.length; i += AT_ONCE) {
			const some = files.slice(i, i + AT_ONCE);
			// Gone in the meantime, or not to be read: as if it were empty.
			const contents = await Promise.all(some.map(({ file }) => vault.cachedRead(file).catch(() => '')));
			contents.forEach((content, n) => {
				if (content.includes(name) && !content.includes('\0')) take(some[n].file, content.replace(/\r\n?/g, '\n'));
			});
		}
	}
}

/** A hit out of a line, shown without its indent. */
function hit(path: string, line: number, column: number, text: string, length: number): Hit {
	return { path, line, column, text: text.trim(), at: column - (text.length - text.trimStart().length), length };
}
