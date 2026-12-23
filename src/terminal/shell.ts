// A shell with a terminal of its own (a pseudo terminal), so that programs
// that draw the whole screen run in it. The plugin carries no binary for it:
// it takes what the system has, `script` on a Mac and Linux, and on Windows the
// console that conpty.ts asks for. Only on a computer: the app of a phone or a
// tablet starts no programs.
import type { ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import { CONPTY } from './conpty.ts';

export type System = 'mac' | 'windows' | 'linux';

/** What the terminal tells of its shell by an escape code of this number (OSC): `tty;<device>` once, and `exit;<code>`. */
export const TOLD = 7777;

const TELL = (what: string, value: string) => `printf '\\033]${TOLD};${what};%s\\007' "${value}"`;

/** A program to start, with its arguments and what it adds to the environment. */
export interface Start {
	program: string;
	args: string[];
	env: Record<string, string | undefined>;
}

const quoted = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

/** How a shell is started: `command` is a line as one types it, such as `bash -l`. */
export function startOf(command: string, system: System, columns: number, rows: number, env: Record<string, string | undefined>): Start {
	const own: Start['env'] = {
		TERM: 'xterm-256color',
		COLORTERM: 'truecolor',
		TERM_PROGRAM: 'another-notepad-pp',
		// Of the terminal that Obsidian itself was started from, if it was.
		TERM_SESSION_ID: undefined,
		TERM_PROGRAM_VERSION: undefined,
	};
	if (system === 'windows') {
		return {
			program: 'powershell.exe',
			args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
				"$ErrorActionPreference = 'Stop'; Add-Type -TypeDefinition $env:ANPP_CONSOLE; exit [NotepadConsole]::Run()"],
			env: {
				...own,
				ANPP_CONSOLE: CONPTY,
				// UTF-8, as most tools of programming write, whatever the language of Windows.
				ANPP_COMMAND: `cmd.exe /d /c "chcp 65001 >nul & ${command}"`,
				ANPP_COLUMNS: String(columns),
				ANPP_ROWS: String(rows),
			},
		};
	}
	// An app that was not started from a terminal has no language, and bash
	// then takes apart what is not English.
	if (!env.LC_ALL && !env.LC_CTYPE && !env.LANG) own.LC_CTYPE = system === 'mac' ? 'UTF-8' : 'C.UTF-8';
	own.BASH_SILENCE_DEPRECATION_WARNING = '1';
	const size = `stty columns ${columns} rows ${rows}`;
	// `script` takes no socket for its input, which is what Node.js gives, so
	// `cat` hands it on through a pipe. The code comes after the shell has
	// ended, and then `cat` still waits: the end of the input ends it.
	if (system === 'mac') {
		return {
			program: '/bin/sh',
			args: ['-c', `cat | { /usr/bin/script -q /dev/null /bin/sh -c "$0"; ${TELL('exit', '$?')}; }`, `${size}; ${TELL('tty', '$(tty)')}; exec ${command}`],
			env: own,
		};
	}
	// This `script` runs its command with $SHELL, and turns the echo off when
	// its own input is no terminal.
	const inner = `${size} echo; ${TELL('tty', '$(tty)')}; SHELL=${quoted(env.SHELL ?? '/bin/sh')}; export SHELL; exec ${command}`;
	return {
		program: '/bin/sh',
		args: ['-c', `cat | { SHELL=/bin/sh script -qefc "$0" /dev/null; ${TELL('exit', '$?')}; }`, inner],
		env: own,
	};
}

/** A frame of the input of conpty.ts. */
export function frame(kind: 0 | 1, bytes: Uint8Array): Uint8Array {
	const framed = new Uint8Array(5 + bytes.length);
	framed[0] = kind;
	new DataView(framed.buffer).setInt32(1, bytes.length, true);
	framed.set(bytes, 5);
	return framed;
}

/** The size of a console as conpty.ts reads it. */
export function sizeBytes(columns: number, rows: number): Uint8Array {
	const bytes = new Uint8Array(4), view = new DataView(bytes.buffer);
	view.setInt16(0, columns, true);
	view.setInt16(2, rows, true);
	return bytes;
}

/** A path as one word of a line typed into the shell that `command` starts. */
export function shellWord(path: string, command: string): string {
	const shell = /^\s*(?:"([^"]+)"|(\S+))/.exec(command);
	const name = (shell?.[1] ?? shell?.[2] ?? '').split(/[\\/]/).pop()!.toLowerCase().replace(/\.exe$/, '');
	if (name === 'powershell' || name === 'pwsh') return `'${path.replace(/'/g, "''")}'`;
	if (name === 'cmd') return `"${path}"`;
	return quoted(path);
}

/** The line that runs a file, out of lines such as `py: python3 {file}`; null when its extension has none. */
export function runLine(commands: string, extension: string, file: string): string | null {
	for (const line of commands.split('\n')) {
		const [, extensions, command] = /^\s*([^:]+):\s*(\S.*)$/.exec(line) ?? [];
		if (!extensions?.split(',').some((other) => other.trim().replace(/^\./, '').toLowerCase() === extension.toLowerCase())) continue;
		return command.includes('{file}') ? command.trim().split('{file}').join(file) : `${command.trim()} ${file}`;
	}
	return null;
}

export interface ShellEvents {
	shown(bytes: Uint8Array): void;
	/** It is over, with the code of the shell on Windows (elsewhere the terminal tells it), or why it did not start. */
	ended(code: number | null, error?: string): void;
}

/** What starts programs, of Node.js, which only the app of a computer has. */
export interface Programs {
	spawn: typeof spawn;
	execFile: typeof execFile;
}

/** A shell that runs. */
export class Shell {
	private process: ChildProcessWithoutNullStreams | null = null;
	private device = '';
	private size: [number, number];
	private readonly programs: Programs;
	private readonly system: System;

	constructor(programs: Programs, system: System, columns: number, rows: number) {
		this.programs = programs;
		this.system = system;
		this.size = [columns, rows];
	}

	start(command: string, folder: string, events: ShellEvents): void {
		const { program, args, env } = startOf(command, this.system, ...this.size, process.env);
		const child = this.process = this.programs.spawn(program, args, {
			cwd: folder,
			env: { ...process.env, ...env },
			windowsHide: true,
			// A group of its own, to end all of it at once.
			detached: this.system !== 'windows',
		});
		let over = false;
		const end = (code: number | null, error?: string) => {
			if (over) return;
			over = true;
			this.process = null;
			events.ended(this.system === 'windows' ? code : null, error);
		};
		child.stdout.on('data', (bytes: Uint8Array) => events.shown(bytes));
		child.stderr.on('data', (bytes: Uint8Array) => events.shown(bytes));
		// Typed while it ends.
		child.stdin.on('error', () => {});
		child.on('error', (error) => end(null, error.message));
		child.on('close', (code) => end(code));
	}

	/** The terminal told its device: from now on its size can be changed. */
	onDevice(device: string): void {
		if (this.device || !/^\/dev\/[\w/]+$/.test(device)) return;
		this.device = device;
		this.sendSize();
	}

	type(bytes: Uint8Array): void {
		this.process?.stdin.write(this.system === 'windows' ? frame(0, bytes) : bytes);
	}

	resize(columns: number, rows: number): void {
		if (columns === this.size[0] && rows === this.size[1]) return;
		this.size = [columns, rows];
		this.sendSize();
	}

	/** Ends it: at the end of the input everything closes by itself, and what holds on is hung up. */
	end(): void {
		const child = this.process;
		if (!child) return;
		child.stdin.end();
		if (this.system === 'windows' || child.pid === undefined) return;
		// The `script` of Linux ends its shell in a way that leaves what runs in
		// its background, so all that has this terminal is hung up, too.
		if (this.system === 'linux' && this.device) this.programs.execFile('pkill', ['-HUP', '-t', this.device.replace('/dev/', '')], () => {});
		try {
			process.kill(-child.pid, 'SIGHUP');
		} catch {
			// It has ended by itself.
		}
	}

	private sendSize(): void {
		if (!this.process) return;
		const [columns, rows] = this.size;
		if (this.system === 'windows') {
			this.process.stdin.write(frame(1, sizeBytes(columns, rows)));
			return;
		}
		if (!this.device) return;
		this.programs.execFile('stty', [this.system === 'mac' ? '-f' : '-F', this.device, 'columns', String(columns), 'rows', String(rows)], () => {});
	}
}
