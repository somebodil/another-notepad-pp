// The bytes and the text of a file, as the editor takes them and gives them back. Nothing here knows
// Obsidian, so the tests run with Node.js alone.
import type { Text } from '@codemirror/state';

const BOM = '\ufeff';

const SNIFF = 8000;

/** Whether a file is UTF-8 text: no NUL byte near its start, and only bytes that UTF-8 allows. */
export function isText(bytes: Uint8Array): boolean {
	if (bytes.subarray(0, SNIFF).includes(0)) return false;
	try {
		new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		return true;
	} catch {
		return false;
	}
}

/** Whether a file starts with the byte order mark of UTF-8. */
export function hasBom(bytes: Uint8Array): boolean {
	return bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
}

const LOOK = 1 << 20;

/** The line break that most lines of a text end with ("\n" when it has none), from its first MB. */
export function lineBreakOf(text: string): string {
	let lf = 0;
	let crlf = 0;
	let cr = 0;
	const end = Math.min(text.length, LOOK);
	for (let i = 0; i < end; i++) {
		const c = text.charCodeAt(i);
		if (c === 10) lf++;
		else if (c === 13) {
			if (text.charCodeAt(i + 1) === 10) {
				crlf++;
				i++;
			} else cr++;
		}
	}
	if (crlf > lf && crlf >= cr) return '\r\n';
	if (cr > lf && cr > crlf) return '\r';
	return '\n';
}

/** The text with every line break as "\n", as the editor counts it. */
export function withLf(text: string): string {
	return text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
}

/** The one span that turns `before` into `after`, between what they have the same at the start and at the end; null when they are the same. */
export function changeBetween(before: string, after: string): { from: number; to: number; insert: string } | null {
	if (before === after) return null;
	const most = Math.min(before.length, after.length);
	let start = 0;
	while (start < most && before.charCodeAt(start) === after.charCodeAt(start)) start++;
	let end = 0;
	while (end < most - start && before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)) end++;
	return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}

/**
 * What the editor does not keep of a file: as long as the editor holds what
 * came, the file goes back exactly as it came. Once edited, it goes back with
 * the line break of most of its lines and with its byte order mark.
 */
export class Original {
	private readonly bom: boolean;
	private lineBreak = '\n';
	private data = '';
	private doc: Text | null = null;

	/** Obsidian may leave the byte order mark out of the text it reads, so the bytes have to tell of it. */
	constructor(bom: boolean) {
		this.bom = bom;
	}

	/** Takes what was read of the file, and returns the text of it for the editor. */
	read(data: string): string {
		this.data = data;
		this.doc = null;
		this.lineBreak = lineBreakOf(data);
		return data.startsWith(BOM) ? data.slice(1) : data;
	}

	/** Tells what the editor holds for what was read last. */
	shownAs(doc: Text): void {
		this.doc = doc;
	}

	/** What to write into the file when the editor holds `doc`. */
	write(doc: Text): string {
		if (doc === this.doc) return this.data;
		return (this.bom ? BOM : '') + doc.sliceString(0, doc.length, this.lineBreak);
	}
}
