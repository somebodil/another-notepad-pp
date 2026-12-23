// Where the keys of the toolbar of a phone or a tablet are chosen: a page of
// the settings with the keys in their order, and a dialog for adding one.
import { FuzzySuggestModal, setIcon } from 'obsidian';
import type { App, FuzzyMatch, SettingDefinitionPage } from 'obsidian';
import { DEFAULT_TOOLBAR, isDefaultToolbar, itemsToAdd, sameItem, toolbarKey } from './toolbar-keys';
import type { ToolbarItem } from './toolbar-keys';
import './internals';

interface ToolbarPage {
	app: App;
	keys: ToolbarItem[];
	visible: () => boolean;
	/** Takes over another toolbar, and draws the page again. */
	change: (keys: ToolbarItem[]) => void;
}

export function toolbarPage({ app, keys, visible, change }: ToolbarPage): SettingDefinitionPage {
	return {
		type: 'page',
		name: 'Keys of the toolbar',
		desc: 'Add, remove and reorder the keys. The one that hides the keyboard always stays at the right end.',
		displayValue: String(keys.length),
		visible,
		items: [
			// Above the list, and not the row that a list can have for this: on
			// a phone that one comes below all the keys.
			{
				name: 'Add a key',
				desc: 'An action, a symbol, or any text that you type. It comes first; drag it to its place.',
				searchable: false,
				action: () => new AddKeyModal(app, keys, (item) => change([item, ...keys])).open(),
			},
			{
				type: 'list',
				heading: 'Keys, from left to right',
				emptyState: 'No keys but the one that hides the keyboard.',
				items: keys.map((item) => {
					const key = toolbarKey(item);
					return {
						id: JSON.stringify(item),
						name: key?.name ?? 'A key that this version does not know',
						icon: key?.icon,
						searchable: false,
					};
				}),
				onDelete: (index) => change(keys.filter((_, i) => i !== index)),
				onReorder: (from, to) => {
					const others = keys.filter((_, i) => i !== from);
					change([...others.slice(0, to), keys[from], ...others.slice(to)]);
				},
			},
			{
				name: 'Original keys',
				desc: 'Put back the keys that the toolbar came with, in their order.',
				searchable: false,
				visible: () => !isDefaultToolbar(keys),
				render: (setting) => {
					setting.addButton((button) => button.setButtonText('Restore').onClick(() => change(DEFAULT_TOOLBAR)));
				},
			},
		],
	};
}

/** Chooses a key that is not on the toolbar yet: an action, a symbol, or the text just typed. */
class AddKeyModal extends FuzzySuggestModal<ToolbarItem> {
	private readonly keys: ToolbarItem[];
	private readonly offered: ToolbarItem[];
	private readonly add: (item: ToolbarItem) => void;

	constructor(app: App, keys: ToolbarItem[], add: (item: ToolbarItem) => void) {
		super(app);
		this.keys = keys;
		this.offered = itemsToAdd(keys);
		this.add = add;
		this.setPlaceholder('Find an action or a symbol, or type the text of a new key');
	}

	getItems(): ToolbarItem[] {
		return this.offered;
	}

	getItemText(item: ToolbarItem): string {
		if ('text' in item && !this.offered.includes(item)) return `A key that types ${item.text}`;
		return toolbarKey(item)!.name;
	}

	override getSuggestions(query: string): FuzzyMatch<ToolbarItem>[] {
		const found = super.getSuggestions(query);
		const typed: ToolbarItem = { text: query };
		if (query.trim() === '' || [...this.keys, ...this.offered].some((item) => sameItem(item, typed))) return found;
		return [...found, { item: typed, match: { score: 0, matches: [] } }];
	}

	override renderSuggestion(match: FuzzyMatch<ToolbarItem>, el: HTMLElement): void {
		super.renderSuggestion(match, el);
		el.addClass('anpp-key-suggestion');
		const icon = el.createSpan({ cls: 'anpp-key-suggestion-icon', prepend: true });
		setIcon(icon, toolbarKey(match.item)?.icon ?? 'type');
	}

	onChooseItem(item: ToolbarItem): void {
		this.add(item);
	}
}
