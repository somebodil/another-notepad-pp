// The keyboard shortcuts of the editor: the keys of each command (commands.ts)
// as the settings change them, how a key is written and shown, and the key
// bindings that come out. Nothing here knows Obsidian, so the tests run with
// Node.js alone.
import type { KeyBinding } from '@codemirror/view';
import { COMMANDS } from './commands.ts';
import type { EditorCommand } from './commands.ts';

/** The keys of the commands that were changed, by id; the others keep the keys they come with. */
export type Shortcuts = Record<string, string[]>;

/** The keys that a command comes with, on a Mac and an iPad (`apple`) or elsewhere. */
export function defaultKeys(id: string, apple: boolean): string[] {
	const command = COMMANDS.get(id);
	return (apple ? command?.mac : undefined) ?? command?.keys ?? [];
}

/** The keys of a command now. */
export function keysOf(id: string, shortcuts: Shortcuts, apple: boolean): string[] {
	return Object.prototype.hasOwnProperty.call(shortcuts, id) ? shortcuts[id] : defaultKeys(id, apple);
}

/** The shortcuts out of the settings file, without what is no key; ids that this version does not know stay. */
export function readShortcuts(saved: unknown): Shortcuts {
	const shortcuts: Shortcuts = {};
	if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return shortcuts;
	const known = saved as Record<string, unknown>;
	// An id is as the ones of commands.ts: never __proto__.
	for (const id of Object.keys(known).filter((id) => /^[a-z0-9-]+$/.test(id))) {
		const keys = known[id];
		if (Array.isArray(keys)) shortcuts[id] = [...new Set(keys.filter((key): key is string => typeof key === 'string' && key !== ''))];
	}
	return shortcuts;
}

const MODIFIERS: Record<string, string> = {
	mod: 'Mod', cmd: 'Meta', meta: 'Meta', m: 'Meta', ctrl: 'Ctrl', control: 'Ctrl', c: 'Ctrl', alt: 'Alt', a: 'Alt', shift: 'Shift', s: 'Shift',
};
const ORDER = ['Mod', 'Ctrl', 'Meta', 'Alt', 'Shift'];

/** A key in its parts: the modifiers, each once and in one order, and the key itself, a letter in lower case. */
function partsOf(key: string): { modifiers: string[]; base: string } {
	// "Mod--" is Mod and the minus key, as CodeMirror reads it.
	const parts = key.split(/-(?!$)/);
	let base = parts.pop() ?? '';
	const modifiers = new Set(parts.map((part) => MODIFIERS[part.toLowerCase()] ?? part));
	if (/^[A-Z]$/.test(base)) {
		modifiers.add('Shift');
		base = base.toLowerCase();
	}
	if (base === ' ') base = 'Space';
	return { modifiers: ORDER.filter((modifier) => modifiers.has(modifier)), base };
}

/** Whether two keys are one on this device: Mod is Cmd on a Mac and an iPad, Ctrl elsewhere. */
export function sameKey(a: string, b: string, apple: boolean): boolean {
	const plain = (key: string) => {
		const { modifiers, base } = partsOf(key);
		const own = new Set(modifiers.map((modifier) => modifier === 'Mod' ? (apple ? 'Meta' : 'Ctrl') : modifier));
		return [...ORDER.filter((modifier) => own.has(modifier)), base].join('-');
	};
	return plain(a) === plain(b);
}

const SYMBOLS: Record<string, string> = { Mod: '⌘', Meta: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧' };
const NAMES: Record<string, string> = { Mod: 'Ctrl', Meta: 'Win', Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift' };
const KEY_NAMES: Record<string, string> = {
	ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', PageUp: 'Page Up', PageDown: 'Page Down',
};

/** A key as people read it: Ctrl+Shift+G, or ⇧⌘G on a Mac and an iPad. */
export function showKey(key: string, apple: boolean): string {
	const { modifiers, base } = partsOf(key);
	const shown = KEY_NAMES[base] ?? (base.length === 1 ? base.toUpperCase() : base);
	if (!apple) return [...new Set(modifiers.map((modifier) => NAMES[modifier])), shown].join('+');
	// In the order of the menus of a Mac.
	return ['Ctrl', 'Alt', 'Shift', 'Mod', 'Meta'].filter((modifier) => modifiers.includes(modifier)).map((modifier) => SYMBOLS[modifier]).join('') + shown;
}

/** What a key event says, as far as it is needed here. */
export interface KeyPress {
	key: string;
	keyCode: number;
	ctrlKey: boolean;
	metaKey: boolean;
	altKey: boolean;
	shiftKey: boolean;
}

// The keys that type a character, by the code of the key, without Shift: so
// that a key is the same one under any layout, and with Alt on a Mac, which
// types another character. CodeMirror matches them so.
const BASE: Record<number, string> = { 32: 'Space', 186: ';', 187: '=', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'" };
for (let code = 48; code <= 57; code++) BASE[code] = String(code - 48);
for (let code = 65; code <= 90; code++) BASE[code] = String.fromCharCode(code + 32);

const ALONE = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph', 'CapsLock', 'Dead', 'Process', 'Unidentified']);

/**
 * The key that a key press makes, in CodeMirror's notation with Mod, so that
 * it means the same on every device; null for a modifier alone, and for a key
 * that types text without Ctrl, Alt or Cmd, which would type no more.
 */
export function keyOf(press: KeyPress, apple: boolean): string | null {
	if (ALONE.has(press.key)) return null;
	const typesText = press.key.length === 1;
	if (typesText && !press.ctrlKey && !press.metaKey && !press.altKey) return null;
	const base = (typesText ? BASE[press.keyCode] : undefined) ?? (press.key.length === 1 ? press.key.toLowerCase() : press.key);
	const modifiers = [
		(apple ? press.metaKey : press.ctrlKey) && 'Mod',
		apple && press.ctrlKey && 'Ctrl',
		!apple && press.metaKey && 'Meta',
		press.altKey && 'Alt',
		press.shiftKey && 'Shift',
	].filter(Boolean);
	return [...modifiers, base].join('-');
}

/**
 * Gives a command one more key, which it then has alone: the commands that had
 * it lose it. Returns the new shortcuts and the ids of those commands.
 */
export function addKey(shortcuts: Shortcuts, id: string, key: string, apple: boolean): { shortcuts: Shortcuts; takenFrom: string[] } {
	const takenFrom: string[] = [];
	let changed = shortcuts;
	for (const other of COMMANDS.keys()) {
		const keys = keysOf(other, changed, apple);
		if (other === id || !keys.some((there) => sameKey(there, key, apple))) continue;
		takenFrom.push(other);
		changed = setKeys(changed, other, keys.filter((there) => !sameKey(there, key, apple)), apple);
	}
	const keys = keysOf(id, changed, apple);
	if (!keys.some((there) => sameKey(there, key, apple))) changed = setKeys(changed, id, [...keys, key], apple);
	return { shortcuts: changed, takenFrom };
}

/** Gives a command these keys; the ones that it comes with are not kept in the settings. */
export function setKeys(shortcuts: Shortcuts, id: string, keys: string[], apple: boolean): Shortcuts {
	const others: Shortcuts = {};
	for (const other of Object.keys(shortcuts)) if (other !== id) others[other] = shortcuts[other];
	const original = defaultKeys(id, apple);
	const same = keys.length === original.length && keys.every((key, i) => key === original[i]);
	if (!same) others[id] = keys;
	return others;
}

/** Whether a key press is one of the keys of a command. */
export function isKeyOf(id: string, press: KeyPress, shortcuts: Shortcuts, apple: boolean): boolean {
	const pressed = keyOf(press, apple);
	return pressed !== null && keysOf(id, shortcuts, apple).some((key) => sameKey(key, pressed, apple));
}

/** The commands whose keys were changed, among those that this version knows. */
export function changedCommands(shortcuts: Shortcuts): string[] {
	return Object.keys(shortcuts).filter((id) => COMMANDS.has(id));
}

/** The commands of this device, by id. */
export function commandsOf(computer: boolean): [string, EditorCommand][] {
	return [...COMMANDS].filter(([, command]) => computer || !command.computer);
}

/**
 * The key bindings of the shortcuts: those of the suggestions apart, to come
 * before all others, and those of folding only while it is on.
 */
export function keyBindings(shortcuts: Shortcuts, apple: boolean, folding: boolean, computer: boolean): { suggestions: KeyBinding[]; others: KeyBinding[] } {
	const suggestions: KeyBinding[] = [], others: KeyBinding[] = [];
	for (const [id, command] of commandsOf(computer)) {
		if (command.folding && !folding) continue;
		for (const key of keysOf(id, shortcuts, apple)) {
			(command.group === 'Suggestions' ? suggestions : others).push({
				key,
				run: command.run,
				scope: command.inSearch ? 'editor search-panel' : undefined,
				preventDefault: command.stopsKey,
			});
		}
	}
	return { suggestions, others };
}
