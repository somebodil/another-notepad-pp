import type { App } from 'obsidian';
import './internals';

/**
 * Extensions of files that are not text, which still go to another app.
 * A file of any other extension that is not text, once open, shows a button
 * for that instead of its content.
 */
export const NOT_TEXT = new Set([
	// archives and packages
	'7z', 'apk', 'appx', 'bz2', 'cab', 'deb', 'dmg', 'gz', 'ipa', 'iso', 'jar', 'msi', 'msix', 'rar', 'rpm', 'tar', 'tgz', 'war', 'xz', 'zip', 'zst',
	// programs and libraries
	'a', 'bin', 'class', 'dll', 'dylib', 'exe', 'lib', 'o', 'pyc', 'pyd', 'so', 'wasm',
	// documents of office programs
	'doc', 'docx', 'epub', 'hwp', 'hwpx', 'numbers', 'odp', 'ods', 'odt', 'pages', 'ppt', 'pptx', 'xls', 'xlsm', 'xlsx',
	// pictures, sound, video and fonts that Obsidian does not show
	'ai', 'avi', 'cr2', 'dng', 'eot', 'heic', 'heif', 'ico', 'm4v', 'mpeg', 'mpg', 'nef', 'otf', 'psd', 'tif', 'tiff', 'ttf', 'wma', 'wmv', 'woff', 'woff2',
	// data and models
	'accdb', 'ckpt', 'db', 'gguf', 'h5', 'hdf5', 'mdb', 'npy', 'npz', 'onnx', 'parquet', 'pickle', 'pkl', 'pt', 'pth', 'safetensors', 'sqlite', 'sqlite3',
]);

/**
 * Sends to the view of `viewType` every file that no view opens, where
 * `wants` says yes to its extension, instead of to another app. Obsidian
 * asks the view registry for the view of a file only when it opens one, so
 * nothing else changes, and a plugin that registers an extension later still
 * gets it. Returns the undo.
 */
export function openOthersIn(app: App, viewType: string, wants: (extension: string) => boolean): () => void {
	const registry = app.viewRegistry;
	if (typeof registry?.getTypeByExtension !== 'function') return () => {};
	// eslint-disable-next-line @typescript-eslint/unbound-method -- kept to be put back as it was, and called with the registry as this
	const own = registry.getTypeByExtension;
	let on = true;
	const patched = (extension: string): string | undefined => {
		const type: unknown = own.call(registry, extension);
		// Obsidian looks the extension up in a plain object, so "constructor"
		// or "__proto__" find something of Object, which is no view.
		if (typeof type === 'string') return type;
		return on && wants(extension) ? viewType : undefined;
	};
	registry.getTypeByExtension = patched;
	return () => {
		on = false;
		// Another plugin may have wrapped it since: then it stays, asking
		// through this one, which now only passes the question on.
		if (registry.getTypeByExtension === patched) registry.getTypeByExtension = own;
	};
}
