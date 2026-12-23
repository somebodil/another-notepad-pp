// Parts of Obsidian that its public typings leave out. Recheck them after
// Obsidian updates: every use has a way out when one is missing.
export {};

declare module 'obsidian' {
	interface App {
		// Knows the view for each extension.
		viewRegistry?: {
			// WorkspaceLeaf.openFile asks it for the view of a file, and hands
			// the file to another app when it answers nothing.
			getTypeByExtension(extension: string): string | undefined;
		};
		// The window of the settings, and the tab of a plugin in it, by the id of the plugin.
		setting?: Record<'open', () => void> & Record<'openTabById', (id: string) => unknown>;
		// Opens a file with the app that the device has for it (on a phone or
		// a tablet, the list of apps to choose from).
		openWithDefaultApp?(path: string): unknown;
	}

	interface WorkspaceTabs {
		// The part of the split that it takes, in percent.
		setDimension?(size: number): void;
	}

	interface WorkspaceMobileDrawer {
		setDimension?(size: number): void;
	}

	interface WorkspaceLeaf {
		// Writes the name and the icon of the view on the tab.
		updateHeader?(): void;
	}

	interface FileView {
		// The title over the file, which renames it when it is changed.
		titleEl: HTMLElement;
		// Every file that comes into the view comes through it, and none (null) when the view is emptied.
		loadFile(file: TFile | null): Promise<unknown>;
		// Called for every file of the vault that is deleted, not only for its own.
		onDelete(file: TFile): Promise<void>;
	}

	interface SettingDefinitionBase {
		// Tells the rows of a list apart when it is drawn again (else the name does).
		id?: string;
		// Before the name, in a row without a control.
		icon?: string;
	}
}

declare global {
	// What the mobile app tells of the keyboard of the screen.
	interface WindowEventMap {
		keyboardWillShow: Event;
		keyboardWillHide: Event & { hasPhysicalKeyboard?: boolean };
	}
}
