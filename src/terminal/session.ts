// A terminal: the screen of xterm.js and the shell behind it. It lives on while
// its view is hidden.
import type { FitAddon } from '@xterm/addon-fit';
import type { ILink, ITheme, Terminal } from '@xterm/xterm';
import { Platform } from 'obsidian';
import { placesIn } from '../symbols';
import { Shell, TOLD } from './shell';
import type { System } from './shell';

export const SYSTEM: System = Platform.isWin ? 'windows' : Platform.isMacOS ? 'mac' : 'linux';

/** What a terminal asks of the plugin. */
export interface SessionHost {
	readonly look: { fontSize: number; fontFamily: string };
	/** The command line of the shell. */
	readonly command: string;
	/** A way to open a place that a program printed, if there is such a file; the line and the column from 1. */
	opener(path: string, folder: string, line: number, column: number): (() => void) | null;
	/** The shell ended by itself and well: its view goes. */
	done(session: Session): void;
}

// The colors of a terminal, plain and bright, by those of Obsidian.
const COLORS = [
	['red', 'brightRed', '--color-red'],
	['green', 'brightGreen', '--color-green'],
	['yellow', 'brightYellow', '--color-yellow'],
	['blue', 'brightBlue', '--color-blue'],
	['magenta', 'brightMagenta', '--color-purple'],
	['cyan', 'brightCyan', '--color-cyan'],
] as const;

/** The colors of the theme of Obsidian, as the terminal takes them: worked out, without variables. */
function themeOf(): ITheme {
	// In the page itself: a hidden terminal is not in it, and has no colors.
	const probe = activeDocument.body.createSpan();
	const color = (variable: string): string => {
		probe.setCssStyles({ color: `var(${variable})` });
		return getComputedStyle(probe).color;
	};
	const background = color('--background-primary'), foreground = color('--text-normal');
	const dark = activeDocument.body.hasClass('theme-dark');
	const theme: ITheme = {
		background,
		foreground,
		cursor: color('--interactive-accent'),
		cursorAccent: background,
		selectionBackground: color('--text-selection'),
		scrollbarSliderBackground: color('--scrollbar-thumb-bg'),
		scrollbarSliderHoverBackground: color('--scrollbar-active-thumb-bg'),
		scrollbarSliderActiveBackground: color('--scrollbar-active-thumb-bg'),
		// Black and white are the ends of the theme: what is meant to be seen
		// on the background is, in a light theme as in a dark one.
		black: dark ? color('--color-base-40') : foreground,
		brightBlack: color('--text-faint'),
		white: dark ? foreground : color('--text-muted'),
		brightWhite: foreground,
	};
	for (const [plain, bright, variable] of COLORS) theme[plain] = theme[bright] = color(variable);
	probe.remove();
	return theme;
}

export class Session {
	readonly el = createDiv({ cls: 'anpp-terminal' });
	private readonly host: SessionHost;
	private readonly folder: string;
	// Where the shell is by now, when it tells (OSC 7).
	private current: string;
	private terminal: Terminal | null = null;
	private fitter: FitAddon | null = null;
	private shell: Shell | null = null;
	private closed = false;
	// The code that the terminal told of its shell.
	private code = 0;
	// Lines for the shell that is still to start.
	private waiting = '';
	private readonly programs = Platform.isDesktop ? import('node:child_process') : null;

	constructor(host: SessionHost, folder: string) {
		this.host = host;
		this.folder = this.current = folder;
	}

	/** Makes the screen, in an element that is on the page by now, and starts the shell. */
	async open(): Promise<void> {
		if (this.terminal) return;
		// Only when a terminal is opened, as it is a third of main.js.
		const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]);
		if (this.closed || this.terminal) return;
		const terminal = this.terminal = new Terminal({
			...this.font(),
			theme: themeOf(),
			cursorBlink: true,
			cursorStyle: 'bar',
			cursorWidth: 2,
			cursorInactiveStyle: 'outline',
			lineHeight: 1.25,
			// Colors that a program chose for a black screen stay readable on a light one.
			minimumContrastRatio: 4.5,
			scrollback: 10000,
			// Shift+drag selects text also in programs that take the mouse; on a Mac it is Option.
			macOptionClickForcesSelection: true,
			...(SYSTEM === 'windows' ? { windowsPty: { backend: 'conpty' as const, buildNumber: 22000 } } : {}),
		});
		this.fitter = new FitAddon();
		terminal.loadAddon(this.fitter);
		terminal.open(this.el);
		terminal.attachCustomKeyEventHandler((evt) => this.takesKey(evt));
		terminal.onData((text) => this.typed(text));
		terminal.onBinary((text) => this.shell?.type(Uint8Array.from(text, (char) => char.charCodeAt(0))));
		terminal.onResize(({ cols, rows }) => this.shell?.resize(cols, rows));
		terminal.parser.registerOscHandler(TOLD, (told) => this.told(told));
		terminal.parser.registerOscHandler(7, (url) => {
			const path = /^file:\/\/[^/]*(\/.*)$/.exec(url)?.[1];
			if (path) {
				try { this.current = decodeURIComponent(path); } catch { /* not a path as it should be */ }
			}
			return true;
		});
		terminal.registerLinkProvider({ provideLinks: (row, give) => give(this.linksOn(row)) });
		this.fit();
		await this.start();
	}

	/** Takes over the font of the settings, if it is another one. */
	useFont(): void {
		if (!this.terminal) return;
		const { options } = this.terminal, { fontSize, fontFamily } = this.font();
		if (options.fontSize === fontSize && options.fontFamily === fontFamily) return;
		Object.assign(options, { fontSize, fontFamily });
		this.fit();
	}

	/** Takes over the colors of the theme of Obsidian, which may bring another font as well. */
	useTheme(): void {
		if (!this.terminal) return;
		this.terminal.options.theme = themeOf();
		this.useFont();
	}

	/** Makes as many columns and rows as there is room for. */
	fit(): void {
		// Hidden, it has no size, and the shell keeps the one it had.
		if (this.el.clientWidth > 0 && this.el.clientHeight > 0) this.fitter?.fit();
	}

	focus(): void {
		this.terminal?.focus();
	}

	hasFocus(): boolean {
		return this.el.contains(this.el.ownerDocument.activeElement);
	}

	/** Types a line into the shell, and Enter; into a new one when it has ended. */
	run(line: string): void {
		if (this.shell) {
			this.typed(`${line}\r`);
			return;
		}
		this.waiting += `${line}\r`;
		void this.start();
	}

	close(): void {
		this.closed = true;
		this.shell?.end();
		this.shell = null;
		this.terminal?.dispose();
		this.terminal = null;
		this.el.remove();
	}

	private font(): { fontSize: number; fontFamily: string } {
		const { fontSize, fontFamily } = this.host.look;
		const own = getComputedStyle(activeDocument.body).getPropertyValue('--font-monospace').trim();
		return { fontSize, fontFamily: fontFamily || own || 'monospace' };
	}

	private async start(): Promise<void> {
		const programs = await this.programs;
		// Asked for twice, or before the screen is there, which starts it.
		if (!programs || !this.terminal || this.shell) return;
		this.code = 0;
		const shell = this.shell = new Shell(programs, SYSTEM, this.terminal.cols, this.terminal.rows);
		shell.start(this.host.command, this.folder, {
			shown: (bytes) => this.terminal?.write(bytes),
			ended: (code, error) => {
				if (error) this.terminal?.write(`${error}\r\n`);
				// After what it still showed.
				this.terminal?.write('', () => this.over(code ?? (error ? 1 : this.code)));
			},
		});
		if (this.waiting) this.typed(this.waiting);
		this.waiting = '';
	}

	private told(told: string): boolean {
		const [what, value = ''] = told.split(';');
		if (what === 'tty') this.shell?.onDevice(value);
		else if (what === 'exit') {
			this.code = Number(value) || 0;
			this.shell?.end();
		}
		return true;
	}

	private over(code: number): void {
		this.shell = null;
		if (this.closed) return;
		if (code === 0) this.host.done(this);
		else this.terminal?.write(`\r\n[${this.host.command}: ended with code ${code}. Press Enter to start it again.]\r\n`);
	}

	private typed(text: string): void {
		if (this.shell) this.shell.type(new TextEncoder().encode(text));
		else if (text === '\r') void this.start();
	}

	/** Copy and paste as terminals have them, where Ctrl+C is not only for that: false leaves the key to the page. */
	private takesKey(evt: KeyboardEvent): boolean {
		if (evt.type !== 'keydown' || SYSTEM === 'mac' || !evt.ctrlKey || evt.altKey) return true;
		const terminal = this.terminal!;
		if (evt.code === 'KeyC' && (evt.shiftKey || terminal.hasSelection())) {
			if (terminal.hasSelection()) void navigator.clipboard.writeText(terminal.getSelection());
			terminal.clearSelection();
			evt.preventDefault();
			return false;
		}
		// The page pastes, and the terminal takes what is pasted.
		return evt.code !== 'KeyV';
	}

	/** The places in files that a row shows, as links; the row from 1. */
	private linksOn(row: number): ILink[] {
		const line = this.terminal?.buffer.active.getLine(row - 1);
		if (!line) return [];
		// A character of Korean takes two cells, so the cell of each character is noted.
		let text = '';
		const cells: number[] = [];
		for (let x = 0; x < line.length; x++) {
			const cell = line.getCell(x);
			if (!cell || cell.getWidth() === 0) continue;
			const chars = cell.getChars() || ' ';
			for (let i = 0; i < chars.length; i++) cells.push(x);
			text += chars;
		}
		return placesIn(text).flatMap(({ from, to, path, line: number, column }) => {
			const open = this.host.opener(path, this.current, number, column);
			return open ? [{
				range: { start: { x: cells[from] + 1, y: row }, end: { x: cells[to - 1] + 1, y: row } },
				text: text.slice(from, to),
				activate: open,
			}] : [];
		});
	}
}
