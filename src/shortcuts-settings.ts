// Where the keyboard shortcuts of the editor are changed: a page of the
// settings with every command (commands.ts) and its keys, as in Obsidian's
// own Hotkeys, whose look it borrows.
import { Notice, Platform, Scope, setIcon } from 'obsidian';
import type { App, SettingDefinitionItem, SettingDefinitionPage } from 'obsidian';
import { COMMANDS, GROUPS } from './commands';
import { APPLE } from './extensions';
import { addKey, changedCommands, commandsOf, defaultKeys, keyOf, keysOf, setKeys, showKey } from './shortcuts';
import type { Shortcuts } from './shortcuts';
import './internals';

interface ShortcutsPage {
	app: App;
	shortcuts: Shortcuts;
	/** Takes over other shortcuts, and draws the page again. */
	change: (shortcuts: Shortcuts) => void;
}

const ANY_MODIFIER = APPLE ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt';

/**
 * Waits for the keys of a new shortcut, shown in `chip`, while no other key
 * handler hears them. Escape or a click elsewhere stops it. Returns a way to
 * stop it.
 */
function listen(app: App, chip: HTMLElement, done: (key: string) => void): () => void {
	const scope = new Scope();
	const stop = () => {
		app.keymap.popScope(scope);
		chip.ownerDocument.removeEventListener('mousedown', stop, true);
		chip.remove();
	};
	scope.register(null, null, (evt) => {
		const plain = !evt.ctrlKey && !evt.metaKey && !evt.altKey && !evt.shiftKey;
		if (evt.key === 'Escape' && plain) {
			stop();
			return false;
		}
		const key = keyOf(evt, APPLE);
		if (key === null) {
			// A key that types text would type no more.
			if (evt.key.length === 1) chip.setText(`With ${ANY_MODIFIER}`);
			return false;
		}
		stop();
		done(key);
		return false;
	});
	app.keymap.pushScope(scope);
	chip.ownerDocument.addEventListener('mousedown', stop, true);
	return stop;
}

export function shortcutsPage({ app, shortcuts, change }: ShortcutsPage): SettingDefinitionPage {
	const changed = changedCommands(shortcuts).length;
	const give = (id: string, key: string) => {
		const { shortcuts: next, takenFrom } = addKey(shortcuts, id, key, APPLE);
		if (takenFrom.length > 0) {
			const names = takenFrom.map((other) => COMMANDS.get(other)!.name).join(', ');
			new Notice(`${showKey(key, APPLE)} was the key of ${names}. Now it is the key of ${COMMANDS.get(id)!.name} alone.`);
		}
		change(next);
	};

	const commands = commandsOf(Platform.isDesktop);
	const shown = GROUPS.filter((group) => commands.some(([, command]) => command.group === group));
	const groups: SettingDefinitionItem[] = shown.map((group) => ({
		type: 'group',
		heading: group,
		items: commands.filter(([, command]) => command.group === group).map(([id, command]) => ({
			name: command.name,
			render: (setting) => {
				const keys = keysOf(id, shortcuts, APPLE);
				const list = setting.controlEl.createDiv({ cls: 'setting-command-hotkeys' });
				for (const key of keys) {
					const chip = list.createSpan({ cls: 'setting-hotkey', text: showKey(key, APPLE) });
					const remove = chip.createSpan({ cls: 'setting-hotkey-icon', attr: { 'aria-label': 'Remove this key' } });
					setIcon(remove, 'x');
					remove.addEventListener('click', () => change(setKeys(shortcuts, id, keys.filter((other) => other !== key), APPLE)));
				}
				if (keys.length === 0) list.createSpan({ cls: 'setting-hotkey mod-empty', text: 'No key' });
				let stop: (() => void) | null = null;
				if (Object.prototype.hasOwnProperty.call(shortcuts, id)) {
					setting.addExtraButton((button) => button
						.setIcon('rotate-ccw')
						.setTooltip(`Restore: ${defaultKeys(id, APPLE).map((key) => showKey(key, APPLE)).join(', ') || 'no key'}`)
						.onClick(() => change(setKeys(shortcuts, id, defaultKeys(id, APPLE), APPLE))));
				}
				setting.addExtraButton((button) => button
					.setIcon('plus-circle')
					.setTooltip('Add a key')
					.onClick(() => {
						stop?.();
						const chip = list.createSpan({ cls: 'setting-hotkey mod-active', text: 'Press the keys' });
						stop = listen(app, chip, (key) => give(id, key));
					}));
				return () => stop?.();
			},
		})),
	}));

	return {
		type: 'page',
		name: 'Keyboard shortcuts',
		desc: 'The keys of every command of the editor while it has the focus, also of moving the cursor and of the suggestions. A key given here goes before a hotkey of Obsidian. The commands of the plugin in the command palette get their keys in Settings, Hotkeys.',
		displayValue: changed === 0 ? '' : `${changed} changed`,
		items: [
			...groups,
			{
				type: 'group',
				items: [{
					name: 'Original shortcuts',
					desc: 'Put back the keys that every command came with.',
					visible: () => changed > 0,
					render: (setting) => {
						setting.addButton((button) => button.setButtonText('Restore all').onClick(() => change({})));
					},
				}],
			},
		],
	};
}
