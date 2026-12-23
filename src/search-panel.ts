// The find and replace bar of the editor, in place of the one of CodeMirror.
// What is looked for is in the state of the editor (its SearchQuery): the bar
// writes it there, and shows it when something else has changed it.
import { ButtonComponent, TextComponent, setIcon, setTooltip } from 'obsidian';
import type { EditorView, Panel, ViewUpdate } from '@codemirror/view';
import {
	SearchQuery,
	closeSearchPanel,
	findNext,
	findPrevious,
	getSearchQuery,
	replaceAll,
	replaceNext,
	selectMatches,
	setSearchQuery,
} from '@codemirror/search';
import { REPLACE_FIELD } from './commands';

type Command = (editor: EditorView) => boolean;

/** The ways of matching that a button turns on and off, with what the button shows. */
const SWITCHES = {
	caseSensitive: ['Aa', 'Match case'],
	wholeWord: ['ab', 'Whole word'],
	regexp: ['.*', 'Regular expression'],
} as const;
type Switch = keyof typeof SWITCHES;
const SWITCH_NAMES = Object.keys(SWITCHES) as Switch[];

class SearchBar implements Panel {
	readonly dom = createDiv({ cls: 'anpp-search' });
	private readonly editor: EditorView;
	private readonly find: TextComponent;
	private readonly replace: TextComponent;
	private readonly switches = new Map<Switch, HTMLElement>();

	constructor(editor: EditorView) {
		this.editor = editor;

		this.find = this.field('Find', findNext, findPrevious);
		// The attribute by which CodeMirror finds the field to go to when the bar is open already.
		this.find.inputEl.setAttr('main-field', 'true');
		const finding = this.dom.createDiv({ cls: 'anpp-search-buttons' });
		for (const name of SWITCH_NAMES) {
			const [text, label] = SWITCHES[name];
			const button = this.flatButton(finding, label, () => this.write({ [name]: !this.query[name] }));
			button.setText(text);
			button.addClass('anpp-search-switch');
			this.switches.set(name, button);
		}
		setIcon(this.flatButton(finding, 'Previous match', () => findPrevious(editor)), 'arrow-up');
		setIcon(this.flatButton(finding, 'Next match', () => findNext(editor)), 'arrow-down');
		this.button(finding, 'All', selectMatches).setTooltip('Select all matches');
		const close = this.flatButton(finding, 'Close search', () => this.close());
		setIcon(close, 'x');
		close.addClass('anpp-search-close');

		this.replace = this.field('Replace', replaceNext);
		this.replace.inputEl.setAttr(REPLACE_FIELD, 'true');
		const replacing = this.dom.createDiv({ cls: 'anpp-search-buttons' });
		this.button(replacing, 'Replace', replaceNext);
		this.button(replacing, 'Replace all', replaceAll);
	}

	mount(): void {
		this.read();
		this.find.inputEl.focus();
		this.find.inputEl.select();
	}

	update({ transactions }: ViewUpdate): void {
		if (transactions.some(({ effects }) => effects.some((effect) => effect.is(setSearchQuery)))) this.read();
	}

	private get query(): SearchQuery {
		return getSearchQuery(this.editor.state);
	}

	private write(changed: Partial<Record<Switch, boolean>> = {}): void {
		const { caseSensitive, wholeWord, regexp } = this.query;
		const query = new SearchQuery({
			caseSensitive, wholeWord, regexp, ...changed,
			search: this.find.getValue(),
			replace: this.replace.getValue(),
		});
		this.editor.dispatch({ effects: setSearchQuery.of(query) });
	}

	private read(): void {
		const { query } = this;
		for (const [name, button] of this.switches) {
			button.toggleClass('is-active', query[name]);
			button.setAttr('aria-pressed', String(query[name]));
		}
		// Setting a value moves the cursor of the field, so not the same one again.
		if (this.find.getValue() !== query.search) this.find.setValue(query.search);
		if (this.replace.getValue() !== query.replace) this.replace.setValue(query.replace);
	}

	private close(): void {
		closeSearchPanel(this.editor);
		this.editor.focus();
	}

	/** A field, with what Enter does in it, and Shift+Enter. */
	private field(name: string, enter: Command, shiftEnter = enter): TextComponent {
		const field = new TextComponent(this.dom).setPlaceholder(name).onChange(() => this.write());
		field.inputEl.setAttr('aria-label', name);
		field.inputEl.addEventListener('keydown', (evt) => {
			if (evt.isComposing) return;
			if (evt.key === 'Enter') (evt.shiftKey ? shiftEnter : enter)(this.editor);
			else if (evt.key === 'Escape') this.close();
			else return;
			evt.preventDefault();
		});
		return field;
	}

	private button(parent: HTMLElement, text: string, run: Command): ButtonComponent {
		return new ButtonComponent(parent).setButtonText(text).onClick(() => { run(this.editor); });
	}

	/** A button that is only its icon, or its two letters. */
	private flatButton(parent: HTMLElement, label: string, run: () => unknown): HTMLElement {
		const button = parent.createEl('button', { cls: 'clickable-icon', type: 'button', attr: { 'aria-label': label } });
		setTooltip(button, label, { placement: 'top' });
		button.addEventListener('click', () => { run(); });
		return button;
	}
}

export function createSearchPanel(editor: EditorView): Panel {
	return new SearchBar(editor);
}
