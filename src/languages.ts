import { completeAnyWord } from '@codemirror/autocomplete';
import { LanguageSupport, StreamLanguage } from '@codemirror/language';
import type { StreamParser } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { Lazy } from './lazy';

const plainText: Extension = [];

/** A language of the old modes of CodeMirror. */
const mode = <T>(parser: StreamParser<T>): Extension => new LanguageSupport(StreamLanguage.define(parser));

// Each language with what a file of it is known by: its extension, or its
// whole name when it has none. In lower case.
const LANGUAGES: Record<string, () => Promise<Extension>> = {
	'c cc cpp cxx h hpp hxx': async () => (await import('@codemirror/lang-cpp')).cpp(),
	'cs csx': async () => mode((await import('@codemirror/legacy-modes/mode/clike')).csharp),
	'css less scss': async () => (await import('@codemirror/lang-css')).css(),
	'dockerfile containerfile': async () => mode((await import('@codemirror/legacy-modes/mode/dockerfile')).dockerFile),
	'go': async () => (await import('@codemirror/lang-go')).go(),
	'html htm svelte vue': async () => (await import('@codemirror/lang-html')).html(),
	'java': async () => (await import('@codemirror/lang-java')).java(),
	'js cjs mjs jsx': async () => (await import('@codemirror/lang-javascript')).javascript({ jsx: true }),
	'json jsonc jsonl': async () => (await import('@codemirror/lang-json')).json(),
	'lua': async () => mode((await import('@codemirror/legacy-modes/mode/lua')).lua),
	'md markdown': async () => (await import('@codemirror/lang-markdown')).markdown(),
	'php': async () => (await import('@codemirror/lang-php')).php(),
	'ps1 psm1': async () => mode((await import('@codemirror/legacy-modes/mode/powershell')).powerShell),
	'py pyi pyw': async () => (await import('@codemirror/lang-python')).python(),
	'r rmd': async () => mode((await import('@codemirror/legacy-modes/mode/r')).r),
	'rb ruby gemfile rakefile': async () => mode((await import('@codemirror/legacy-modes/mode/ruby')).ruby),
	'rs': async () => (await import('@codemirror/lang-rust')).rust(),
	'sh bash zsh': async () => mode((await import('@codemirror/legacy-modes/mode/shell')).shell),
	'sql': async () => (await import('@codemirror/lang-sql')).sql(),
	'swift': async () => mode((await import('@codemirror/legacy-modes/mode/swift')).swift),
	'toml': async () => mode((await import('@codemirror/legacy-modes/mode/toml')).toml),
	'ts cts mts tsx': async () => (await import('@codemirror/lang-javascript')).javascript({ jsx: true, typescript: true }),
	'xml svg xsd xsl': async () => (await import('@codemirror/lang-xml')).xml(),
	'yaml yml': async () => (await import('@codemirror/lang-yaml')).yaml(),
};

// The words of the file as suggestions, beside those that some languages have
// of their own. Not in plain text, where they would be in the way.
const words = EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]);

// All the editors share one of each.
const languages = new Map(Object.entries(LANGUAGES).flatMap(([keys, make]) => {
	const language = new Lazy<Extension>(async () => [await make(), words], plainText);
	return keys.split(' ').map((key): [string, Lazy<Extension>] => [key, language]);
}));

/** The language of a file by its extension, or by its name when it has none (Dockerfile). */
export function languageFor(key: string): Extension | Promise<Extension> {
	return languages.get(key.toLowerCase())?.get() ?? plainText;
}
