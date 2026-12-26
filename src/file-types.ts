import type { Plugin } from 'obsidian';
import './internals';

/**
 * Which extensions open in this editor, and which in some other view: those
 * that the plugin has registered, and what the view registry of Obsidian says
 * of the others.
 */
export class FileTypes {
	private readonly plugin: Plugin;
	private readonly viewType: string;
	private readonly wanted: () => string[];
	private readonly registered = new Set<string>();

	/** `wanted`: the extensions of the settings, in lower case, as Obsidian has those of the files. */
	constructor(plugin: Plugin, viewType: string, wanted: () => string[]) {
		this.plugin = plugin;
		this.viewType = viewType;
		this.wanted = wanted;
	}

	/**
	 * Registers the extensions of the settings, and returns those that another
	 * plugin or view already has. All in one go: Obsidian then updates every
	 * file in the file explorer once, and not once for each extension (which
	 * made turning the plugin on slow in a big vault: in one go, in a vault of
	 * 3,000 files, on in 24 ms rather than 77, off in 3 ms rather than 46,
	 * 2026-12-15). When one is taken, Obsidian takes none of them, and they go
	 * one by one.
	 */
	register(): string[] {
		const extensions = [...new Set(this.wanted())];
		if (this.claim(extensions)) return [];
		return extensions.filter((extension) => !this.claim([extension]));
	}

	/**
	 * Whether a view opens files of the extension, and not another app. One
	 * added to the settings since the plugin started is registered here, so
	 * that it works without a reload.
	 */
	opens(extension: string): boolean {
		if (this.registered.has(extension)) return true;
		if (this.wanted().includes(extension) && this.claim([extension])) return true;
		return this.viewOf(extension) !== undefined;
	}

	/** Whether it is this editor that opens files of the extension. */
	opensHere(extension: string): boolean {
		return this.registered.has(extension) || this.viewOf(extension) === this.viewType;
	}

	private viewOf(extension: string): string | undefined {
		return this.plugin.app.viewRegistry?.getTypeByExtension(extension);
	}

	private claim(extensions: string[]): boolean {
		try {
			this.plugin.registerExtensions(extensions, this.viewType);
		} catch {
			return false;
		}
		for (const extension of extensions) this.registered.add(extension);
		return true;
	}
}
