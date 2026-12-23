import assert from 'node:assert/strict';
import * as programs from 'node:child_process';
import test from 'node:test';
import { Shell, frame, runLine, shellWord, sizeBytes, startOf } from './shell.ts';
import type { System } from './shell.ts';

const HERE: System = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
const COMMAND = HERE === 'windows' ? 'cmd.exe /d' : 'bash --norc --noprofile';

/** A shell that runs, what it showed, and a way to wait for something in it. */
async function run(command = COMMAND) {
	const shell = new Shell(programs, HERE, 91, 21);
	let shown = '', over: string | true | null = null;
	const decoder = new TextDecoder();
	shell.start(command, process.cwd(), {
		shown: (bytes) => {
			shown += decoder.decode(bytes, { stream: true });
			const device = /\]7777;tty;([\w/]*)/.exec(shown);
			if (device) shell.onDevice(device[1]);
			if (/\]7777;exit;\d+/.test(shown)) shell.end();
		},
		ended: (_code, error) => { over = error ?? true; },
	});
	const until = async (what: RegExp | 'end') => {
		for (let i = 0; i < 400; i++) {
			if (what === 'end' ? over : what.test(shown)) return;
			await new Promise((r) => setTimeout(r, 25));
		}
		throw new Error(`no ${String(what)} in ${JSON.stringify(shown)}`);
	};
	return { shell, until, shown: () => shown, over: () => over, type: (text: string) => shell.type(new TextEncoder().encode(text)) };
}

test('a shell has a terminal of the size asked for, takes a new size, and tells its code', { skip: HERE === 'windows' }, async () => {
	const { shell, until, type, shown } = await run();
	type('stty size; echo 한글 | cat; [ -t 0 ] && echo is-a-terminal\r');
	await until(/21 91\r?\n한글\r?\nis-a-terminal/);
	shell.resize(133, 44);
	await new Promise((r) => setTimeout(r, 300));
	type('stty size\r');
	await until(/44 133/);
	type('sleep 20\r');
	await new Promise((r) => setTimeout(r, 200));
	type('\x03');
	type('exit 3\r');
	await until('end');
	assert.match(shown(), /\]7777;exit;3\b/);
});

test('a shell that is ended takes what runs in it along', { skip: HERE === 'windows' }, async () => {
	const { shell, until, type, shown } = await run();
	type('sleep 47 & echo "pid=$!."; wait\r');
	await until(/pid=\d+\./);
	const pid = Number(/pid=(\d+)\./.exec(shown())![1]);
	shell.end();
	await until('end');
	await new Promise((r) => setTimeout(r, 300));
	assert.throws(() => process.kill(pid, 0));
});

test('a shell that is not there says so and ends', { skip: HERE === 'windows' }, async () => {
	const { until, shown } = await run('/no/such-shell');
	await until('end');
	assert.match(shown(), /such-shell/);
	assert.match(shown(), /exit;(126|127)/);
});

test('a path is one word in every shell', () => {
	assert.equal(shellWord("/a b/it's.py", 'bash -l'), `'/a b/it'\\''s.py'`);
	assert.equal(shellWord("C:\\a b\\it's.py", 'powershell.exe -NoLogo'), "'C:\\a b\\it''s.py'");
	assert.equal(shellWord('C:\\a.py', '"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -NoLogo'), "'C:\\a.py'");
	assert.equal(shellWord('C:\\a b.py', 'cmd'), '"C:\\a b.py"');
	assert.equal(shellWord('C:\\a.py', '"C:\\Program Files\\Git\\bin\\bash.exe" -l'), "'C:\\a.py'");
});

test('the line that runs a file', () => {
	const commands = 'py: python3 {file}\njs, .mjs: node\n\nnonsense\nc: cc {file} -o a && ./a';
	assert.equal(runLine(commands, 'PY', "'a.py'"), "python3 'a.py'");
	assert.equal(runLine(commands, 'mjs', "'a.mjs'"), "node 'a.mjs'");
	assert.equal(runLine(commands, 'c', "'a.c'"), "cc 'a.c' -o a && ./a");
	assert.equal(runLine(commands, 'txt', "'a.txt'"), null);
});

test('the frames of the console of Windows', () => {
	assert.deepEqual([...frame(0, new Uint8Array([7, 8]))], [0, 2, 0, 0, 0, 7, 8]);
	assert.deepEqual([...frame(1, sizeBytes(300, 40))], [1, 4, 0, 0, 0, 44, 1, 40, 0]);
});

test('Windows starts in UTF-8, and a language is given only where there is none', () => {
	assert.match(startOf('powershell.exe', 'windows', 80, 24, {}).env.ANPP_COMMAND!, /chcp 65001 >nul & powershell\.exe"$/);
	assert.equal(startOf('bash', 'mac', 80, 24, {}).env.LC_CTYPE, 'UTF-8');
	assert.equal(startOf('bash', 'mac', 80, 24, { LANG: 'ko_KR.UTF-8' }).env.LC_CTYPE, undefined);
});
