# another-notepad-pp

An editor for the files in your [Obsidian](https://obsidian.md) vault that are not notes: scripts, settings, logs, data. They open in a tab like a note does, on a computer, a phone and a tablet, instead of in another app. It is built on [CodeMirror 6](https://codemirror.net/), the editor inside Obsidian itself.

![A Python file open beside the file explorer, with the find and replace bar](assets/editor.png)

The [user guide](USER-GUIDE.md) explains every part of it.

## What it does

- **It opens whatever nothing else opens.** `.txt`, `.log`, `.csv`, `.ini`, a `Dockerfile` without an extension, an extension nobody knows. Notes, pictures, PDFs, and the files of other plugins open as before, and so do archives, office documents, and programs, which go to another app.
- **It never harms a file.** One that turns out not to be text is not shown, and nothing is written into it: a button hands it to another app. A text keeps its line breaks and its byte order mark, and is written only when you change it.
- **It colors code** in 24 languages, in the colors of your Obsidian theme or in one of 45 themes. Blocks fold, brackets close themselves, and the words of the file are suggested while you type.
- **It finds and replaces** with match case, whole words, and regular expressions, and edits in many places at once with several cursors.
- **It knows its way around code** without a language server, in any language: the next occurrence, the definition, the usages in all files, the structure of a file, and the way back.
- **It has a terminal,** on a computer: F12 opens a real one below the editor, for bash, PowerShell or any other shell. Shift+F10 runs the open file in it, and a place such as `src/a.ts:12` that a program prints is a link.
- **Its keys are yours.** Every command of the editor has its shortcuts in the settings, and each can be changed.
- **On a phone or a tablet** a row of keys sits above the keyboard: indent, arrows, undo and redo, the symbols of code, comment, find, and a key that puts the keyboard down. Add, remove and reorder them, or make one that types a text of your own, such as `=> `.
- **It makes and renames files** with any extension, which Obsidian by itself does not. A tab shows the whole name, so `app.ts` and `app.js` are not mixed up.

| The keys above the keyboard of a phone | Choosing them |
| --- | --- |
| ![the toolbar](assets/toolbar.png) | ![the keys in the settings](assets/toolbar-settings.png) |

The name is a bow to the idea of one editor for every text file. The plugin has nothing else to do with Notepad++.

## Installation

You need Obsidian 1.13.0 or later. In **Settings → Community plugins**, choose **Browse**, search for another-notepad-pp, install it, and enable it.

By hand: put `main.js`, `manifest.json`, and `styles.css` of a [release](https://github.com/somebodil/another-notepad-pp/releases) into the folder `.obsidian/plugins/another-notepad-pp` of your vault, and enable the plugin in the same place.

Turn off other plugins that open code files, or they and this one want the same extensions.

## First steps

1. Click a file that is not a note, and it opens. The file explorer shows files of every kind only with **Detect all file extensions** on, in **Settings → Files and links**.
2. Run **Create code file** from the command palette to make one.
3. Look at **Settings → another-notepad-pp**.

![The settings](assets/settings.png)

## What it reaches outside the vault

- The plugin itself uses no network, collects nothing, and needs no account.
- The terminal starts a shell of your computer when you open it. What you run there has your rights, as in any other terminal: it can read and change files outside the vault, and use the network. Without the terminal open, the plugin starts no program.
- A file that is not text can be handed to the app your computer or phone opens it with, when you press the button for it. Everything else the plugin reads and writes is in the vault.

## State

0.9.0 was checked inside Obsidian 1.15.1, in the desktop app and in its emulation of the mobile app, on a Mac. On Windows 11 the last version checked was 0.8.2, and in the app for Android, on the Android emulator, 0.6.0. The terminal has not run on Linux.

In the desktop app and its emulation of the mobile app, a test vault was opened and its files were clicked or tapped in the file explorer (`e2e/desktop.mjs`):

- Files of the list, a `.txt` file, a file of an unknown extension, and a `Dockerfile`, coloured by its name, opened in the editor. A file of a language that no file had brought in yet was coloured by the first frame drawn.
- A theme chosen came to the open editor and to the next one opened, and a step of zoom changed the font and left the gutters as they were. Settings that another program wrote into the settings file came to the open editor.
- An archive went to another app, and a note and a picture opened as before. A binary file and a text in EUC-KR were not shown, their button handed them to another app, and neither was written, also not when the tab went on to another file or closed, or when the file changed while it was open. A change to a text file was saved.
- With the setting off, a file of an unknown extension went to another app. A plugin that registered an extension later got it, and an extension of the list that another view already had was left to it, while the others were taken; with none taken, they were all registered at once, and the file explorer was updated once for all of them. Turned off, the plugin opened nothing more.
- On the computer there was no toolbar. In the emulation of the mobile app, it was at the bottom of the view while the editor had the focus. Tapped with a finger, its keys typed a bracket with its closing one, indented, moved the cursor (on and on while held), undid and redid, commented a line out, and put the keyboard down, and the editor kept the focus. A key held while the toolbar went stopped.
- In the settings, in both, keys of the toolbar were added (an action, and a text of one's own), moved, removed, several right after each other, saved, and the original ones put back; in the emulation also dragged by a finger. An open editor took the new keys over at once, left out one that the plugin does not know, and kept the one that puts the keyboard down. The actions that can be added did what they say, except for those of find and replace, which were not tapped.
- On the computer, a file was made in the root of the vault, one beside another file, and one in a folder that was not there yet; a name that was there opened its file, unchanged. Renaming refused a name with a colon, without an extension, with an extension that nothing opens, and of another file, each with its reason. A `.py` file renamed to `.md` went on as a note in its tab, and renamed to `.js` as code again. Every button of the find and replace bar did what it says.
- Keys pressed as a keyboard does, in both: Cmd+F opened find and Cmd+R replace, each with the cursor in its field, and Escape closed the bar. In the bar, Cmd+F went to the find field, Cmd+G from match to match, and Cmd+Z stayed the field's own. Cmd+D selected one occurrence at a time, an arrow and a letter worked as before, and Cmd+P, which the editor does not have, opened Obsidian's command palette. With replace changed to Cmd+H in the settings, Cmd+H opened it in the open editor at once, and Cmd+R did nothing more.
- On the page of the keyboard shortcuts, on the computer, the 89 commands showed in their nine groups. A key pressed after the plus (Cmd+E, a hotkey of Obsidian) was added, and Escape stopped the waiting, the settings staying open. The key of Find given to Replace was taken from Find, with a notice. The x removed a key, only the changed commands were saved, and Restore all put back every key.

The commands for code and the terminal, on the computer (`e2e/code.mjs`), with bash on the Mac and PowerShell on Windows:

- F7 went from occurrence to occurrence, and Shift+F6 selected all of them. The definition was found in the file, and in two other files with both to choose from; the usages came from all files, none from `node_modules`. Back returned to the other file, in its tab.
- F12 opened the terminal in about half a second on the Mac and one on Windows, hid it with the shell running on, and showed it again, also from a note. Korean, Ctrl+C, another size of the pane, a second terminal, and links to files worked. A shell that ended badly said so and started again with Enter, and turning the plugin off left no process behind.
- The terminal took over the dark and the light theme at once, also one that was hidden meanwhile. In the emulation of the mobile app nothing of it is there, neither settings nor shortcuts nor commands.
- In a file of 400,000 lines, F7 took about 25 ms, the usages 0.07 s and the structure 0.16 s. In a vault of 3,000 code files, all usages of a name that is there 170,000 times took 0.4 s.

The same two ran it under hard cases (`e2e/stress.mjs`), in a vault of 5,000 files, where turning the plugin on took about 0.01 s:

- A log of 21 MB in 400,000 lines opened in about 0.1 s and saved a change in less. A JSON file of 3.6 MB on one line opened in about 0.1 s. A file of 30 MB of random bytes was told not text in 0.02 s.
- Sixty tabs opened, about 0.05 s each, each with its file, and closed.
- Files with Windows, old Mac, and mixed line breaks, and a CSV with a byte order mark, kept every byte, when only opened and when changed.
- `x.constructor`, `y.__proto__`, `名前.テキスト`, `UPPER.TXT`, and a file without an extension opened in the editor.
- Quick switching in one tab between text and binary files showed the last file it took, as it is, and a change went into that file only. A change made just before switching was saved.
- A change from outside showed while the cursor stayed by its text, and merged with typing not yet saved.
- A file removed while open did not come back, and one renamed while open saved under its new name. Two tabs of one file showed each other's changes.
- Turned off and on with tabs open, the plugin showed their files again and saved them.
- No file that was only opened, and no file that is not text, changed.

Against 0.4.1, measured in turn on the same Mac: ten steps of zoom with 48 tabs open took about 28 ms instead of 33 ms, as a font is now made once for each size. Turning the plugin on and off, opening tabs and large files, and saving took as long as before. Of the 65 ms or so that a new tab takes, about 6 ms are the plugin's.

In the Obsidian app for Android (1.15.1, on Android 17), in the Android emulator as a phone and as a tablet, files were tapped with a finger in the file explorer (`e2e/android.mjs`). A `.txt` file, a `.log` file, a file of an unknown extension, a `.py` file, and a `Dockerfile` opened in the editor and not in another app. An archive went to another app, a note opened as a note, and a binary file and a text in EUC-KR were not shown and kept every byte. With the keyboard up, the editor filled the room above it, with the toolbar right above the keyboard, and what was typed was saved, line breaks of Windows kept. A finger on the keys of the toolbar typed a bracket with its closing one, undid it, and moved the cursor while held, and the keyboard stayed up; its last key put the keyboard down, and the toolbar went with it. In the settings, a finger added a key with a text of one's own, removed another and dragged a third, and the toolbar then had those keys, and the new one typed its text. Turned the other way and back, the editor still showed its file.

On a real iPhone, a `.json` file opened in the editor, coloured, and took typing with the keyboard up (0.3.1, before the toolbar). Nothing has run on a real Android phone or tablet, nor on an iPad, and the toolbar has not run on a real iPhone.

## Development

You need [Node.js](https://nodejs.org) 24 or later.

```bash
npm install
npm run dev     # rebuilds main.js on every change
npm run check   # type check, the rules of the community directory's review, and the tests of the parts without Obsidian
npm run build   # type check, then the main.js of a release
```

`e2e/desktop.mjs` runs a build inside the desktop app of Obsidian, on a vault that it makes, and checks what the plugin does through the debugging port of the app, first as a computer and then in the emulation of the mobile app: `node e2e/desktop.mjs <work folder> <folder with the three files> <Obsidian program> <label>`. `e2e/stress.mjs`, with the same arguments, does the same with big files, odd names, many tabs, quick switching, changes from outside, and a vault of 5,000 files, and prints how long things take.

`e2e/code.mjs`, with the same arguments, checks the commands for code and the terminal.

`e2e/android.mjs` does it in the Obsidian app for Android, on a device or an emulator that adb reaches (the app's APK is in the releases of `obsidianmd/obsidian-releases`): `node e2e/android.mjs <label> <folder for screenshots> [folder with the three files]`, with `ADB` set to the command that runs adb. It writes its files into the vault AcmeTest, which it makes when no vault is open, and stops if another vault is open.

GitHub Actions checks, builds and attests a release when a tag with the version of `manifest.json` is pushed. The message of the tag becomes the notes of the release.

## Acknowledgements

- another-notepad-pp began as a fork of [CM Code Editor](https://github.com/gapmiss/cm-code-editor) by gapmiss. Since 0.9.0 it is a project of its own and holds no code of that plugin, but it owes it the idea: a CodeMirror editor for code files in a vault, with dialogs that create and rename them.
- The terminal is drawn by [xterm.js](https://github.com/xtermjs/xterm.js), the themes come from [react-codemirror](https://github.com/uiwjs/react-codemirror), and the indent guides from [codemirror-indentation-markers](https://github.com/replit/codemirror-indentation-markers), all under the MIT license.

## License

[MIT](LICENSE)
