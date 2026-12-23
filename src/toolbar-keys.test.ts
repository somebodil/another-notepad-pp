import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TOOLBAR, isDefaultToolbar, itemsToAdd, readToolbar, sameItem, toolbarKey } from './toolbar-keys.ts';
import { DEFAULT_SETTINGS, readSettings } from './settings.ts';

test('every key of the toolbar that the plugin comes with does something', () => {
	assert.equal(DEFAULT_TOOLBAR.length, 40);
	for (const item of DEFAULT_TOOLBAR) assert.ok(toolbarKey(item), JSON.stringify(item));
});

test('a key is an action by its id, or text that it types; nothing is found in Object', () => {
	assert.equal(toolbarKey({ action: 'undo' })?.name, 'Undo');
	assert.equal(toolbarKey({ text: 'undo' })?.name, 'undo');
	assert.equal(toolbarKey({ text: 'undo' })?.icon, undefined);
	assert.equal(toolbarKey({ action: 'constructor' }), null);
	assert.equal(toolbarKey({ action: 'of a later version' }), null);
});

test('the toolbar out of the settings: without one, the original; else what is a key, each once, and unknown actions too', () => {
	assert.equal(readToolbar(undefined), DEFAULT_TOOLBAR);
	assert.equal(readToolbar('undo'), DEFAULT_TOOLBAR);
	assert.deepEqual(readToolbar([]), []);
	assert.deepEqual(
		readToolbar([{ action: 'undo' }, null, 3, {}, { text: '' }, { text: 5 }, { text: '=>' }, { action: 'undo' }, { action: 'later' }, { text: '=>', more: 1 }]),
		[{ action: 'undo' }, { text: '=>' }, { action: 'later' }],
	);
});

test('what can be added is what is not there, in no double', () => {
	const toAdd = itemsToAdd(DEFAULT_TOOLBAR);
	assert.ok(toAdd.length > 0);
	assert.ok(toAdd.every((item) => 'action' in item && !DEFAULT_TOOLBAR.some((there) => sameItem(there, item))));
	const all = itemsToAdd([]);
	assert.equal(all.length, toAdd.length + DEFAULT_TOOLBAR.length);
	assert.ok(all.every((item, i) => all.findIndex((other) => sameItem(other, item)) === i));
	assert.deepEqual(itemsToAdd(all), []);
});

test('the original toolbar is known, also once saved and read again, and a changed one is not it', () => {
	assert.ok(isDefaultToolbar(readToolbar(JSON.parse(JSON.stringify(DEFAULT_TOOLBAR)))));
	assert.ok(!isDefaultToolbar(DEFAULT_TOOLBAR.slice(1)));
	assert.ok(!isDefaultToolbar([...DEFAULT_TOOLBAR].reverse()));
});

test('settings saved by a version without toolbar keys get the original ones, and keep the others', () => {
	assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
	assert.deepEqual(readSettings({ fontSize: 20 }), { ...DEFAULT_SETTINGS, fontSize: 20 });
});
