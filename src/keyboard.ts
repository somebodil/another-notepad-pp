import { Component } from 'obsidian';
import './internals';

/** The keyboard of the screen of a phone or a tablet. The app tells of it by events on the window: once for all the editors. */
export class ScreenKeyboard extends Component {
	private readonly onChange: () => void;
	private up: boolean | null = null;

	constructor(onChange: () => void) {
		super();
		this.onChange = onChange;
	}

	override onload(): void {
		this.registerDomEvent(window, 'keyboardWillShow', () => this.set(true));
		this.registerDomEvent(window, 'keyboardWillHide', (evt) => {
			if (!evt.hasPhysicalKeyboard) this.set(false);
		});
	}

	isUp(): boolean {
		// The app keeps its height in a variable of the page, read only when
		// first needed: reading a style makes the page work it out.
		this.up ??= parseFloat(getComputedStyle(activeDocument.documentElement).getPropertyValue('--keyboard-height')) > 0;
		return this.up;
	}

	private set(up: boolean): void {
		this.up = up;
		this.onChange();
	}
}
