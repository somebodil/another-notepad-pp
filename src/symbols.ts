// Symbols by their text alone, the same for every language: a word is letters,
// digits and _, and a line defines one when it looks as definitions do in the
// common languages. No parser and no language server, so it is quick and works
// in a language that nothing here knows, and now and then it is wrong. Nothing
// here knows Obsidian, so the tests run with Node.js alone.

const WORD = /[\p{L}\p{N}\p{M}_]/u;

/** Whether the character that ends or starts at a place in the text belongs to a word. */
function isWordAt(text: string, at: number): boolean {
	const char = text[at];
	if (char === undefined) return false;
	const code = char.charCodeAt(0);
	if (code < 128) return code === 95 || (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
	return WORD.test(char);
}

/** The word at a place, or that ends there; null where there is none. */
export function wordAt(text: string, at: number): { from: number; to: number } | null {
	let from = at, to = at;
	while (from > 0 && isWordAt(text, from - 1)) from--;
	while (isWordAt(text, to)) to++;
	return from === to ? null : { from, to };
}

/** Where a word stands in a text as a whole word, in order. */
export function occurrencesOf(word: string, text: string): number[] {
	const found: number[] = [];
	if (word === '') return found;
	for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
		if (!isWordAt(text, at - 1) && !isWordAt(text, at + word.length)) found.push(at);
	}
	return found;
}

/** The occurrence after a place, or before it, going round at the end of the text. */
export function nextOf(occurrences: number[], from: number, forward: boolean): number | null {
	if (occurrences.length === 0) return null;
	return forward
		? occurrences.find((at) => at > from) ?? occurrences[0]
		: [...occurrences].reverse().find((at) => at < from) ?? occurrences[occurrences.length - 1];
}

export type Kind = 'type' | 'function' | 'variable' | 'key';

export interface Definition {
	name: string;
	kind: Kind;
	// From 0, as CodeMirror's offsets.
	line: number;
	column: number;
	// The columns that the line is indented by.
	indent: number;
	// The whole line.
	text: string;
}

const NAME = '([\\p{L}_$][\\p{L}\\p{N}_$]*)';
const rule = (kind: Kind, source: string, flags = 'u') => ({ kind, pattern: new RegExp(source, flags) });

// Words before a definition that say who sees it or how it is kept.
const MODIFIERS = '(?:(?:export|default|declare|public|private|protected|internal|abstract|final|static|sealed|open|override|async|virtual|inline|extern|unsafe|pub(?:\\([\\w: ]+\\))?|data|partial|readonly|local|suspend|constexpr|const|get|set)\\s+)*';

// The first that fits names the definition of a line; the name is the last group.
const RULES = [
	rule('type', `^\\s*${MODIFIERS}(?:class|interface|struct|enum(?:\\s+class)?|union|trait|protocol|record|namespace|module|mod|type|actor|object|extension)\\s+${NAME}`),
	rule('type', `^\\s*typedef\\b.*\\b${NAME}\\s*;`),
	rule('type', `^\\s*impl(?:<[^>]*>)?\\s+(?:.*\\sfor\\s+)?${NAME}`),
	rule('function', `^\\s*${MODIFIERS}(?:function\\*?|def|fn|func|fun|sub|proc|procedure|defn-?|defmacro|macro)\\s+(?:\\([^)]*\\)\\s*)?(?:[\\w$]+(?:\\.|::|:))*${NAME}`),
	rule('function', `^\\s*#\\s*define\\s+${NAME}`),
	rule('function', `^\\s*macro_rules!\\s+${NAME}`),
	rule('type', `^\\s*create\\s+(?:or\\s+replace\\s+)?(?:temp(?:orary)?\\s+)?(?:table|view|index|function|procedure|trigger|schema|type)\\s+(?:if\\s+not\\s+exists\\s+)?(?:[\\w"]+\\.)?["\`]?${NAME}`, 'iu'),
	// name = function, name = (a) =>, name: function
	rule('function', `^\\s*${MODIFIERS}(?:(?:let|var|val)\\s+)?(?:[\\w$]+\\.)*${NAME}\\s*(?::[^=]*)?[=:]\\s*(?:async\\s*)?(?:function\\b|(?:\\([^)]*\\)|[\\w$]+)\\s*(?::[^=]+)?=>|lambda\\b)`),
	rule('variable', `^\\s*${MODIFIERS}(?:let|var|val|const|my|our|local|static|readonly|declare)\\s+(?:mut\\s+|-\\w+\\s+)*\\$?${NAME}\\s*(?:[=:;,]|$)`),
	// A method or a function of the C family: with a type before it, or a block after it.
	rule('function', `^\\s*${MODIFIERS}(?:[\\w$<>\\[\\],.?:]+[\\s*&]+)+(?:[\\w$]+::)*~?${NAME}\\s*\\([^;=]*\\)?[^;=]*\\{?\\s*$`),
	rule('function', `^\\s*${MODIFIERS}[#*]?${NAME}\\s*(?:<[^>]*>)?\\([^;=]*\\)\\s*(?::[^{;]+)?\\{`),
	// A typed variable: int count = 0;
	rule('variable', `^\\s*${MODIFIERS}[A-Za-z_][\\w<>\\[\\],.?:]*[\\s*&]+${NAME}(?:\\[[^\\]]*\\])*\\s*=(?!=)`),
	rule('variable', `^\\s*\\$?${NAME}\\s*(?::\\s*[^=]+)?:?=(?!=)`),
	// A target of a Makefile, a key of a YAML file.
	rule('key', `^${NAME}\\s*:(?:\\s|$)`),
];

// They start a statement and define nothing, though the line may look like it.
const STATEMENT = /^\s*(?:\}\s*)?(?:return|throw|await|yield|if|elif|elsif|else|for|foreach|while|until|do|switch|case|default\s*:|when|match|catch|except|finally|try|with|using|import|from|include|require|new|delete|goto|raise|assert|echo|print|puts|and|or|not|in|then|fi|done|esac|end|super|this\s*\()(?![\p{L}\p{N}_$])/u;
const COMMENT = /^\s*(?:\/\/|\/\*|\*(?!\s*\w+\s*\()|#(?!\s*define\b)|--|;|<!--|%)/;
// The longest line looked at: longer ones are data, or minified.
const LONGEST = 400;

/** What a line defines, if it looks like a definition. */
export function definitionIn(text: string, line = 0): Definition | null {
	if (text.length > LONGEST || COMMENT.test(text) || STATEMENT.test(text)) return null;
	for (const { kind, pattern } of RULES) {
		const match = pattern.exec(text);
		if (!match) continue;
		const written = match[match.length - 1];
		// $name in PHP and the shell is the symbol `name`, as the words are.
		const name = written.replace(/^\$+/, '');
		if (!name) continue;
		// The name is near the end of what matched, before the parentheses after it.
		const column = placeOf(name, match[0], kind);
		if (column < 0) continue;
		return { name, kind, line, column, indent: indentOf(text), text };
	}
	return null;
}

/** Where the name stands as a whole word in what a rule matched: the first time, but after its keyword when that is the same word. */
function placeOf(name: string, matched: string, kind: Kind): number {
	const places = occurrencesOf(name, matched);
	if (kind === 'function' && matched.includes('(')) {
		const called = places.find((at) => /^\s*(?:<[^>]*>)?\(/.test(matched.slice(at + name.length)));
		if (called !== undefined) return called;
	}
	return places[0] ?? -1;
}

function indentOf(text: string): number {
	let columns = 0;
	for (const char of text) {
		if (char === '\t') columns += 4;
		else if (char === ' ') columns++;
		else break;
	}
	return columns;
}

/** Every definition of a text, a line each. */
export function definitionsIn(text: string): Definition[] {
	const found: Definition[] = [];
	text.split(/\r\n|\r|\n/).forEach((line, number) => {
		const definition = definitionIn(line, number);
		if (definition) found.push(definition);
	});
	return found;
}

/** What the list of a file's structure shows: its types and functions, and the variables and keys that stand at its outermost level. */
export function structureOf(text: string): Definition[] {
	return definitionsIn(text).filter(({ kind, indent }) => kind === 'type' || kind === 'function' || indent === 0);
}

const WEIGHT: Record<Kind, number> = { type: 3, function: 3, variable: 2, key: 1 };

/**
 * The definition of a word that one means at a line of the same text: a type
 * or a function before a variable, and of several the last one above the line,
 * as the nearer hides the one further up.
 */
export function definitionFor(word: string, text: string, line: number): Definition | null {
	if (!text.includes(word)) return null;
	const own = definitionsIn(text).filter(({ name }) => name === word);
	const heaviest = Math.max(...own.map(({ kind }) => WEIGHT[kind]));
	const best = own.filter(({ kind }) => WEIGHT[kind] === heaviest);
	const above = best.filter((definition) => definition.line <= line);
	return above[above.length - 1] ?? best[0] ?? null;
}

/** How many folders two paths share from the top: what is near comes first. */
export function sharedFolders(a: string, b: string): number {
	const one = a.split('/').slice(0, -1), other = b.split('/').slice(0, -1);
	let shared = 0;
	while (shared < one.length && one[shared] === other[shared]) shared++;
	return shared;
}

/** A place in a file that a program printed: `src/a.ts:12:5`, `File "a.py", line 3`, `a.ts(12,5)`. Lines and columns from 1, as printed. */
export interface PrintedPlace {
	from: number;
	to: number;
	path: string;
	line: number;
	column: number;
}

const PRINTED = [
	/File "([^"]+)", line (\d+)/g,
	/((?:[A-Za-z]:[\\/])?[\p{L}\p{N}_@.+\-~\\/]*[\p{L}\p{N}_-]\.?[\p{L}\p{N}_]+)(?::(\d+)(?::(\d+))?|\((\d+),(\d+)\))/gu,
];

export function placesIn(printed: string): PrintedPlace[] {
	const found: PrintedPlace[] = [];
	for (const pattern of PRINTED) {
		for (const match of printed.matchAll(pattern)) {
			const from = match.index ?? 0, to = from + match[0].length;
			if (found.some((other) => from < other.to && other.from < to)) continue;
			found.push({ from, to, path: match[1], line: Number(match[2] ?? match[4]), column: Number(match[3] ?? match[5] ?? 1) });
		}
	}
	return found;
}
