import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { KeyBinding } from '@codemirror/view';
import { defaultKeymap, historyKeymap } from '@codemirror/commands';
import { foldKeymap } from '@codemirror/language';
import { searchKeymap } from '@codemirror/search';
import { closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { COMMANDS, GROUPS } from './commands.ts';
import { addKey, changedCommands, commandsOf, defaultKeys, keyBindings, keyOf, keysOf, readShortcuts, sameKey, setKeys, showKey } from './shortcuts.ts';
import type { KeyPress } from './shortcuts.ts';

const PLATFORMS = [['mac', true], ['win', false], ['linux', false]] as const;

test('every key that CodeMirror binds is bound here, to a command of the same name, on every platform', () => {
	const bindings: KeyBinding[] = [...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap];
	for (const [platform, apple] of PLATFORMS) {
		for (const binding of bindings) {
			const key = binding[platform] ?? binding.key;
			if (!key) continue;
			const pairs: [string, KeyBinding['run']][] = [[key, binding.run]];
			if (binding.shift) pairs.push([`Shift-${key}`, binding.shift]);
			for (const [wanted, run] of pairs) {
				// The suggestions are moved by functions made for the keymap: they have no name.
				const found = [...COMMANDS].some(([id, command]) => command.run.name === run!.name
					&& defaultKeys(id, apple).some((there) => sameKey(there, wanted, apple)));
				assert.ok(found, `${platform}: ${wanted} → ${run!.name || 'a function without a name'}`);
			}
		}
	}
});

test('find is Mod+F and replace is Mod+R: Ctrl on Windows and Linux, Cmd on a Mac', () => {
	assert.deepEqual(defaultKeys('search', false), ['Mod-f']);
	assert.deepEqual(defaultKeys('replace', false), ['Mod-r']);
	assert.deepEqual(defaultKeys('replace', true), ['Mod-r']);
	assert.equal(showKey('Mod-f', false), 'Ctrl+F');
	assert.equal(showKey('Mod-r', true), '⌘R');
});

test('commands have names of their own and a group of the settings', () => {
	const names = [...COMMANDS.values()].map((command) => command.name);
	assert.equal(new Set(names).size, names.length);
	for (const command of COMMANDS.values()) assert.ok(GROUPS.includes(command.group), command.name);
});

const press = (key: string, keyCode: number, held: Partial<KeyPress> = {}): KeyPress =>
	({ key, keyCode, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held });

test('a key pressed is written with Mod, by the key of the keyboard, and keys that type text need Ctrl, Alt or Cmd', () => {
	assert.equal(keyOf(press('f', 70, { ctrlKey: true }), false), 'Mod-f');
	assert.equal(keyOf(press('f', 70, { metaKey: true }), true), 'Mod-f');
	assert.equal(keyOf(press('f', 70, { ctrlKey: true }), true), 'Ctrl-f');
	assert.equal(keyOf(press('f', 70, { metaKey: true }), false), 'Meta-f');
	assert.equal(keyOf(press('G', 71, { ctrlKey: true, shiftKey: true }), false), 'Mod-Shift-g');
	// Korean input: the key of F types ㄹ.
	assert.equal(keyOf(press('ㄹ', 70, { ctrlKey: true }), false), 'Mod-f');
	// Option and [ type “ on a Mac.
	assert.equal(keyOf(press('“', 219, { altKey: true }), true), 'Alt-[');
	assert.equal(keyOf(press(' ', 32, { ctrlKey: true }), false), 'Mod-Space');
	assert.equal(keyOf(press('F3', 114, { shiftKey: true }), false), 'Shift-F3');
	assert.equal(keyOf(press('Enter', 13), false), 'Enter');
	assert.equal(keyOf(press('ArrowUp', 38, { altKey: true }), false), 'Alt-ArrowUp');
	assert.equal(keyOf(press('a', 65), false), null);
	assert.equal(keyOf(press('A', 65, { shiftKey: true }), false), null);
	assert.equal(keyOf(press(' ', 32), false), null);
	assert.equal(keyOf(press('Control', 17, { ctrlKey: true }), false), null);
	assert.equal(keyOf(press('Process', 229), false), null);
});

test('keys are shown as people read them, and one key written two ways is one', () => {
	assert.equal(showKey('Shift-Mod-g', false), 'Ctrl+Shift+G');
	assert.equal(showKey('Shift-Mod-g', true), '⇧⌘G');
	assert.equal(showKey('Alt-A', false), 'Alt+Shift+A');
	assert.equal(showKey('Ctrl-Space', true), '⌃Space');
	assert.equal(showKey('Mod-ArrowUp', false), 'Ctrl+↑');
	assert.equal(showKey('Mod--', false), 'Ctrl+-');
	assert.equal(showKey('Mod-Alt-\\', true), '⌥⌘\\');
	assert.ok(sameKey('Mod-r', 'Ctrl-r', false));
	assert.ok(!sameKey('Mod-r', 'Ctrl-r', true));
	assert.ok(sameKey('Mod-r', 'Cmd-r', true));
	assert.ok(sameKey('Shift-Mod-g', 'Mod-Shift-g', false));
	assert.ok(sameKey('Alt-A', 'Shift-Alt-a', true));
	assert.ok(!sameKey('Mod-g', 'Mod-Shift-g', false));
});

test('the shortcuts out of the settings: only lists of keys, each once; ids of a later version stay', () => {
	assert.deepEqual(readShortcuts(undefined), {});
	assert.deepEqual(readShortcuts([['Mod-f']]), {});
	assert.deepEqual(readShortcuts('Mod-f'), {});
	const read = readShortcuts(JSON.parse('{"search":["Mod-f","Mod-f",3,"","Mod-e"],"later":["F5"],"replace":"Mod-r","__proto__":["x"]}'));
	assert.deepEqual(read, { search: ['Mod-f', 'Mod-e'], later: ['F5'] });
	assert.equal(Object.getPrototypeOf(read), Object.prototype);
	assert.deepEqual(changedCommands(read), ['search']);
	assert.deepEqual(keysOf('later', read, false), ['F5']);
	assert.deepEqual(keysOf('constructor', {}, false), []);
});

test('a key given to a command is taken from the commands that had it; the keys a command comes with are not kept', () => {
	const { shortcuts, takenFrom } = addKey({}, 'replace', 'Mod-f', false);
	assert.deepEqual(takenFrom, ['search']);
	assert.deepEqual(shortcuts, { search: [], replace: ['Mod-r', 'Mod-f'] });
	assert.deepEqual(addKey(shortcuts, 'replace', 'Ctrl-f', false), { shortcuts, takenFrom: [] });
	// Escape closes the suggestions, the extra cursors and the find bar, by turns.
	assert.deepEqual(addKey({}, 'go-to-line', 'Escape', true).takenFrom, ['complete-close', 'simplify-selection', 'close-search']);
	assert.deepEqual(setKeys(shortcuts, 'search', ['Mod-f'], false), { replace: ['Mod-r', 'Mod-f'] });
	assert.deepEqual(setKeys({}, 'undo', [], false), { undo: [] });
});

test('the key bindings: the keys of now, the suggestions apart, the find bar, and folding only while it is on', () => {
	const { suggestions, others } = keyBindings({ replace: ['Mod-h'] }, false, false, true);
	assert.ok(suggestions.length > 0 && suggestions.every((binding) => [...COMMANDS.values()].some((command) => command.group === 'Suggestions' && command.run === binding.run)));
	assert.ok(others.some((binding) => binding.key === 'Mod-h' && binding.scope === 'editor search-panel'));
	assert.ok(!others.some((binding) => binding.key === 'Mod-r'));
	assert.ok(others.some((binding) => binding.key === 'Mod-f' && binding.scope === 'editor search-panel'));
	assert.ok(others.some((binding) => binding.key === 'Mod-z' && binding.preventDefault && binding.scope === undefined));
	assert.ok(!others.some((binding) => binding.run === COMMANDS.get('fold')!.run));
	assert.ok(keyBindings({}, true, true, true).others.some((binding) => binding.key === 'Mod-Alt-[' && binding.run === COMMANDS.get('fold')!.run));
	// Backspace deletes a bracket pair before it deletes one character.
	const backspace = keyBindings({}, false, true, true).others.filter((binding) => binding.key === 'Backspace').map((binding) => binding.run);
	assert.deepEqual(backspace, [COMMANDS.get('delete-bracket-pair')!.run, COMMANDS.get('delete-left')!.run]);
});

test('a phone has no commands of the terminal, nor their keys', () => {
	const run = COMMANDS.get('terminal')!.run;
	const bound = (computer: boolean) => keyBindings({}, false, true, computer).others.some((binding) => binding.run === run);
	assert.ok(bound(true));
	assert.ok(!bound(false));
	assert.ok(!commandsOf(false).some(([, { group }]) => group === 'Terminal'));
});
