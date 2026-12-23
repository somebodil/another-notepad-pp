import { Component, Platform, setIcon } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import { toolbarKey } from './toolbar-keys';
import type { ToolbarItem, ToolbarKey } from './toolbar-keys';
import type { PluginSettings } from './settings';

/** What the toolbar asks of the plugin. */
export interface ToolbarHost {
	readonly settings: Pick<PluginSettings, 'mobileToolbar' | 'toolbarKeys'>;
	/** Whether the keyboard of the screen is up, on a phone or a tablet. */
	keyboardUp(): boolean;
}

// Always at the right end, whatever keys the settings have: without it the
// keyboard of an iPhone would stay up.
const HIDE: ToolbarKey = { name: 'Hide keyboard', icon: 'keyboard-off', run: (view) => view.contentDOM.blur() };

/**
 * The keys that a code editor needs and the keyboard of a phone or a tablet
 * lacks, in a row above it, as the app shows its own row for notes: while the
 * content of the editor (and not its search field) has the focus, and on
 * Android only while the keyboard of the screen is up, as a file that opens
 * takes the focus without it. Made when it first shows.
 */
export class MobileToolbar extends Component {
	private readonly parent: HTMLElement;
	private readonly editor: EditorView;
	private readonly host: ToolbarHost;
	private readonly repeat = new KeyRepeat();
	private readonly keys = new Map<Element, ToolbarKey>();
	private bar: HTMLElement | null = null;
	// What the bar was made of: the settings give another array for another toolbar.
	private items: ToolbarItem[] | null = null;
	private focused = false;

	constructor(parent: HTMLElement, editor: EditorView, host: ToolbarHost) {
		super();
		this.parent = parent;
		this.editor = editor;
		this.host = host;
	}

	override onload(): void {
		const content = this.editor.contentDOM;
		this.registerDomEvent(content, 'focus', () => this.focus(true));
		this.registerDomEvent(content, 'blur', () => this.focus(false));
	}

	override onunload(): void {
		this.repeat.stop();
		this.bar?.remove();
	}

	/** Shows or hides the row, and makes it anew for other keys: for a change of the focus, the keyboard or the settings. */
	update(): void {
		const { mobileToolbar, toolbarKeys } = this.host.settings;
		const typing = mobileToolbar && this.focused && (Platform.isIosApp || this.host.keyboardUp());
		if (typing && this.items !== toolbarKeys) this.build(toolbarKeys);
		if (!typing) this.repeat.stop();
		this.parent.toggleClass('is-typing', typing);
	}

	private focus(focused: boolean): void {
		this.focused = focused;
		this.update();
	}

	private build(items: ToolbarItem[]): void {
		this.repeat.stop();
		this.bar?.remove();
		this.keys.clear();
		this.items = items;
		const bar = (this.bar = this.parent.createDiv({ cls: 'anpp-toolbar' }));
		const row = bar.createDiv({ cls: 'anpp-toolbar-keys' });
		for (const item of items) {
			const key = toolbarKey(item);
			if (key) this.addKey(row, key);
		}
		this.addKey(bar, HIDE).addClass('mod-hide');

		// The focus, and with it the keyboard, stays in the editor; and a key
		// held long brings up no menu.
		bar.addEventListener('mousedown', (evt) => evt.preventDefault());
		bar.addEventListener('contextmenu', (evt) => evt.preventDefault());
		bar.addEventListener('pointerdown', (evt) => {
			const key = this.keyAt(evt);
			this.repeat.start(key?.repeats ? () => key.run(this.editor) : null);
		});
		// pointercancel: the finger scrolls the row instead.
		for (const type of ['pointerup', 'pointercancel', 'pointerout'] as const) bar.addEventListener(type, () => this.repeat.stop());
		bar.addEventListener('click', (evt) => {
			if (!this.repeat.ran) this.keyAt(evt)?.run(this.editor);
		});
	}

	private addKey(parent: HTMLElement, key: ToolbarKey): HTMLElement {
		const el = parent.createDiv({ cls: 'anpp-toolbar-key', attr: { role: 'button', 'aria-label': key.name } });
		if (key.icon) setIcon(el, key.icon);
		else el.createSpan({ text: key.name });
		this.keys.set(el, key);
		return el;
	}

	private keyAt(evt: Event): ToolbarKey | undefined {
		const el = (evt.target as Element | null)?.closest('.anpp-toolbar-key');
		return el ? this.keys.get(el) : undefined;
	}
}

// A held key starts again after this, and then every so often.
const HOLD = 400;
const AGAIN = 60;

/** Runs a held key again and again, as a keyboard does with its arrow keys. */
class KeyRepeat {
	/** Whether the key ran while it was held: lifting the finger off it then does not run it once more. */
	ran = false;
	private timer = 0;

	/** A finger comes down on a key: one that repeats, or not (null). */
	start(run: (() => unknown) | null): void {
		this.stop();
		this.ran = false;
		if (!run) return;
		const again = () => {
			this.ran = true;
			run();
			this.timer = window.setTimeout(again, AGAIN);
		};
		this.timer = window.setTimeout(again, HOLD);
	}

	stop(): void {
		window.clearTimeout(this.timer);
	}
}
