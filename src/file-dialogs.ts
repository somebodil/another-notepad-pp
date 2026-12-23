// The dialogs that ask for the name of a file: of a new one, and another one
// for a file that is there.
import { FileView, Modal, Setting, TFile, normalizePath } from 'obsidian';
import type { App, TAbstractFile, TextComponent, WorkspaceLeaf } from 'obsidian';
import type { FileTypes } from './file-types';
import type { PluginSettings } from './settings';
import { VIEW_TYPE } from './view';
import './internals';

/** Why a name does not do, and the settings tab where that can be changed. */
interface Refusal {
	reason: string;
	settingsTab?: string;
}

/**
 * A form with a field for a name, and one button. `accept` does the work, or
 * says why it cannot: then the dialog stays open and shows it.
 */
abstract class NameDialog extends Modal {
	protected field!: TextComponent;
	private refusal!: HTMLElement;

	protected abstract readonly heading: string;
	protected abstract readonly action: string;
	/** Fills the row of the field: what it starts with, and what else belongs there. */
	protected abstract fill(row: Setting): void;
	protected abstract accept(name: string): Promise<Refusal | null>;

	override onOpen(): void {
		this.setTitle(this.heading);
		// Enter in any part of a form submits it.
		const form = this.contentEl.createEl('form', { cls: 'anpp-name-dialog' });
		const row = new Setting(form).setName('Name').addText((field) => {
			this.field = field.setPlaceholder('File name').onChange(() => this.show(null));
		});
		this.refusal = form.createDiv({ cls: 'anpp-refusal', attr: { role: 'alert', id: 'anpp-refusal' } });
		this.field.inputEl.setAttr('aria-describedby', 'anpp-refusal');
		const buttons = form.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { cls: 'mod-cta', text: this.action, type: 'submit' });
		form.addEventListener('submit', (evt) => {
			evt.preventDefault();
			void this.submit();
		});
		this.fill(row);
		this.field.inputEl.focus();
	}

	override onClose(): void {
		this.contentEl.empty();
	}

	private async submit(): Promise<void> {
		const name = this.field.getValue().trim();
		let refusal: Refusal | null = { reason: 'Type a name first.' };
		if (name !== '') {
			try {
				refusal = await this.accept(name);
			} catch (error) {
				// What Obsidian or the disk does not take, such as a ":" in the name.
				refusal = { reason: error instanceof Error ? error.message : String(error) };
			}
		}
		if (refusal) this.show(refusal);
		else this.close();
	}

	private show(refusal: Refusal | null): void {
		this.field.inputEl.setAttr('aria-invalid', refusal ? 'true' : null);
		this.refusal.setText(refusal?.reason ?? '');
		const tab = refusal?.settingsTab;
		const { setting } = this.app;
		if (tab === undefined || !setting) return;
		this.refusal.createEl('button', { cls: 'mod-link', text: 'Open settings', type: 'button' }).addEventListener('click', () => {
			setting.open();
			setting.openTabById(tab);
		});
	}
}

export class NewFileDialog extends NameDialog {
	protected readonly heading = 'Create code file';
	protected readonly action = 'Create';
	private readonly folder: string;
	private readonly extensions: string[];
	private extension: string;

	/** The file goes into `near`, or beside it when it is a file; without it, into the default folder. */
	constructor(app: App, { extensions, defaultFolder }: Pick<PluginSettings, 'extensions' | 'defaultFolder'>, near?: TAbstractFile) {
		super(app);
		const folder = near instanceof TFile ? near.parent : near;
		this.folder = normalizePath(folder ? folder.path : defaultFolder.trim());
		this.extensions = extensions.length > 0 ? extensions : ['txt'];
		this.extension = this.extensions[0];
	}

	protected fill(row: Setting): void {
		row.setDesc(this.folder === '/' ? 'In the root of the vault' : `In ${this.folder}`);
		row.addDropdown((choice) => {
			for (const extension of [...this.extensions].sort()) choice.addOption(extension, `.${extension}`);
			choice.setValue(this.extension).onChange((extension) => { this.extension = extension; });
			choice.selectEl.setAttr('aria-label', 'Extension');
		});
	}

	protected async accept(name: string): Promise<null> {
		const { vault, workspace } = this.app;
		const path = normalizePath(`${this.folder}/${name}.${this.extension}`);
		// One that is there is opened, and nothing is written over it.
		let file = vault.getFileByPath(path);
		if (!file) {
			// A name may have folders in it, too.
			const folder = path.slice(0, Math.max(0, path.lastIndexOf('/')));
			if (folder !== '' && !vault.getFolderByPath(folder)) await vault.createFolder(folder);
			file = await vault.create(path, '');
		}
		await workspace.getLeaf('tab').openFile(file, { active: true });
		return null;
	}
}

/** Gives a file another name, its extension too, which the rename of Obsidian leaves as it is. */
export class RenameDialog extends NameDialog {
	protected readonly heading = 'Rename with extension';
	protected readonly action = 'Rename';
	private readonly file: TFile;
	private readonly fileTypes: FileTypes;
	private readonly settingsTab: string;

	/** `settingsTab`: the tab with the list of extensions. */
	constructor(app: App, file: TFile, fileTypes: FileTypes, settingsTab: string) {
		super(app);
		this.file = file;
		this.fileTypes = fileTypes;
		this.settingsTab = settingsTab;
	}

	protected fill(): void {
		const { inputEl } = this.field.setValue(this.file.name);
		// Typing changes the name; the extension is there to be changed, too.
		inputEl.setSelectionRange(0, this.file.basename.length);
	}

	protected async accept(name: string): Promise<Refusal | null> {
		const { file, app: { vault, fileManager } } = this;
		if (name === file.name) return null;
		const forbidden = [...'\\/:*?"<>|'].filter((character) => name.includes(character));
		if (forbidden.length > 0) return { reason: `A name cannot have ${forbidden.join(' ')} in it.` };
		const [, extension] = /[^]\.([^.]+)$/.exec(name) ?? [];
		if (extension === undefined) return { reason: 'The name needs an extension, such as .txt.' };
		// Obsidian would hand the file to another app from then on.
		if (!this.fileTypes.opens(extension.toLowerCase())) {
			return { reason: `Nothing in Obsidian opens .${extension} files. Add it to the file extensions of the settings. `, settingsTab: this.settingsTab };
		}
		const path = normalizePath(file.parent ? `${file.parent.path}/${name}` : name);
		const there = vault.getAbstractFileByPath(path);
		// On a disk that takes A and a for one, it can be the file itself.
		if (there !== null && there !== file) return { reason: 'Another file has that name.' };

		const old = file.extension;
		await fileManager.renameFile(file, path);
		if (file.extension !== old) await this.showInItsView();
		return null;
	}

	/** Obsidian leaves the open tabs as they are, so a .txt renamed to .md would stay in the editor of code. */
	private async showInItsView(): Promise<void> {
		const { file, app: { workspace } } = this;
		const isOurs = this.fileTypes.opensHere(file.extension);
		const tabs: WorkspaceLeaf[] = [];
		workspace.iterateAllLeaves((leaf) => { tabs.push(leaf); });
		for (const tab of tabs) {
			const { view } = tab;
			if (view instanceof FileView && view.file === file && isOurs !== (view.getViewType() === VIEW_TYPE)) await tab.openFile(file);
		}
	}
}
