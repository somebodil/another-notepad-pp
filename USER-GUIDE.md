# Guide to another-notepad-pp

What each part does, and every setting. The [README](README.md) tells what the plugin is for and how to install it.

- Files: [which open here](#which-files-open-here), [make one](#make-a-file), [rename one](#rename-a-file-with-its-extension)
- Editing: [the editor](#the-editor), [find and replace](#find-and-replace), [getting around in code](#getting-around-in-code), [shortcuts](#shortcuts)
- [The terminal](#the-terminal)
- [On a phone or a tablet](#on-a-phone-or-a-tablet)
- [Settings](#settings), [languages](#languages), [when something is wrong](#when-something-is-wrong)

## Which files open here

There are two ways for a file to come to this editor.

- **Its extension is on the list** in the setting **File extensions**. The editor then holds on to it, also when a plugin that starts later wants it. An extension that another plugin had first stays with that plugin, and a notice at the start tells you.
- **Nobody else opens it,** and **Open every other file here** is on, as it is at first. That takes in `.txt`, `.log`, `.csv`, `.tsx`, a `Dockerfile` or `Makefile` without an extension, and extensions nobody knows. Otherwise Obsidian would hand such a file to another app of the computer, or on a phone or a tablet ask which app should open it.

Notes, pictures, PDFs, audio, and video open as before. Archives, office documents, and programs (`.zip`, `.docx`, `.hwp`, `.exe` and the like) go to another app.

A file that turns out not to be text, because it holds bytes that text does not have or is in another encoding than UTF-8 (an old `.csv` in EUC-KR, say), is not shown. The editor says so, nothing in the file changes, and a button opens it in another app.

The file explorer always shows the files of the list. The others it shows only with **Detect all file extensions** on, in **Settings → Files and links**.

The tab of a file has its whole name. The title over the text leaves the extension out, because what you type there changes the name only.

## Make a file

Right-click a folder, or a file to put the new one beside it, and choose **Create code file here**. Or run **Create code file** from the command palette: it uses the folder in the setting **Default folder**.

Type a name, choose the extension beside it, and press Enter. The file opens in a new tab.

- The extension offered first is the first one of the setting **File extensions**, so put the one you need most at its start.
- A `/` in the name makes folders: `tools/clean` puts `clean` into `tools`.
- If the file is there already, it is opened as it is.

## Rename a file with its extension

Obsidian's own renaming keeps the extension. To change it as well, right-click the file and choose **Rename with extension**, or run **Rename file with extension** while it is open. The name is selected up to its extension, so you can type over it or go on to the end.

- The tabs of the file follow: `notes.txt` renamed to `notes.md` becomes a note in its tab, and a note renamed to `.txt` comes to this editor.
- An extension that nothing in Obsidian opens is refused, since the file would go to another app from then on. The message has a link to the settings, where you can add the extension to the list. It then works right away.

## The editor

What you type is saved by itself, as in a note. A file keeps its line breaks as they were (`\r\n` of Windows, `\n`, or a lone `\r`) and a byte order mark at its start, and a file you only open and close is not written at all.

When the file changes elsewhere while it is open, such as by another app or by sync, the editor takes in only the part that changed: the cursor stays where it was, and what you typed and was not saved yet is merged with it.

- **Suggestions** come while you type, or with Ctrl+Space: the words of the file in every language that is colored, and what JavaScript, TypeScript, CSS, HTML, SQL, and Python themselves know.
- **Tab and Shift+Tab** move the lines of every cursor and selection in and out by the **Tab size**, in spaces.
- **An opening bracket or quote** brings its closing one. The partner of the bracket at the cursor is marked, and so is every other place with the word at the cursor.
- **The arrows beside the line numbers** fold a block away.
- **Several cursors:** Alt+click sets one more, Ctrl/Cmd+D takes in the next place with the same text, and a drag with Alt held selects a rectangle.
- **Join lines:** Ctrl+Shift+J puts the next line, or the selected lines, on one line.
- **The wheel of the mouse** with Ctrl or Cmd held changes the size of the font, in all the files that are open.

## Find and replace

Ctrl/Cmd+F opens a bar below the text, with what is selected already in it. Ctrl/Cmd+R opens the same bar in its second field.

| In the bar | What it does |
| --- | --- |
| Enter, or the arrow down | To the next match |
| Shift+Enter, or the arrow up | To the match before |
| **Aa** | Capital and small letters count |
| **ab** | Only whole words |
| **.\*** | What you type is a regular expression |
| **All** | A cursor at every match, to change them all by typing |
| **Replace**, or Enter in the second field | Replaces this match and goes to the next |
| **Replace all** | Replaces every match |
| Escape | Closes the bar |

## Getting around in code

These work the same in every language, as they go by the text: a definition is a line that looks like one in the common languages. There is nothing to install or to index. In return they are sometimes wrong: two things of the same name are one symbol to them.

- **Next occurrence** (F7) and **previous** (Shift+F7) of the symbol under the cursor, round the end of the file.
- **Go to the definition** (Ctrl/Cmd+B, or Ctrl/Cmd+click): in the file first, then in the other files. With several to choose from, a list shows them, the nearest folder first. On the definition itself, the same key shows the usages. When nothing looks like a definition, as with a parameter, it goes to the first mention in the file.
- **Find usages** (Alt+F7) in all files that open in this editor. Type to narrow the list.
- **Structure of the file** (Ctrl/Cmd+F12): its types, functions, and outermost variables. Type to find one.
- **Back** and **forward** (Ctrl/Cmd+Alt+Left and Right) to where a jump started. With no jump to undo, the keys are Obsidian's own.
- **Rename in the file** (Shift+F6): selects the symbol everywhere in the file, so that you type the new name once.

The lists leave out files over 1 MB and the folders of others' code, such as `node_modules`, `venv`, `dist`, and `build`. On a phone or a tablet, add these commands to the [toolbar](#choose-the-keys).

## The terminal

On a computer, F12 opens a terminal below the editor or the note, and F12 in the terminal hides it again. What runs in it goes on while it is hidden. On most Macs F12 needs the Fn key; Alt+F12 does the same, and you can [choose another key](#change-a-shortcut).

- It is a real terminal: `vim`, `top`, `ssh`, and the like work. It takes the colors of your Obsidian theme, light or dark, and the font of the editor.
- **New terminal**, in the command palette, opens another one in a tab beside it. Closing a tab, or `exit`, ends its shell.
- **Run the file in the terminal** (Shift+F10, on a Mac also Ctrl+R) saves the open file and runs it with the command for its extension. You can [change the commands](#settings).
- A place that a program prints, such as `src/a.ts:12:5` or `File "a.py", line 3`, is a link when the file is in the vault.
- While the terminal has the focus, keys go to the shell and not to Obsidian, except Cmd on a Mac and the key that hides it. On Windows and Linux, Ctrl+C copies when something is selected and stops the program otherwise, and Ctrl+V pastes.

There is no terminal on a phone or a tablet: the Obsidian app there cannot start programs.

## Shortcuts

Those that the editor starts with. Mod is Cmd on a Mac and Ctrl elsewhere.

| Find | |
| --- | --- |
| Find, replace | Mod+F, Mod+R |
| Next match, the one before | Mod+G or F3, with Shift |
| Go to a line | Mod+Alt+G |

| Code | |
| --- | --- |
| Next occurrence of the symbol, the one before | F7, Shift+F7 |
| Definition | Mod+B, or Mod+click |
| Usages | Alt+F7 |
| Structure of the file | Mod+F12 |
| Back, forward | Mod+Alt+Left, Mod+Alt+Right |
| Select the symbol everywhere, to rename it | Shift+F6 |
| Show or hide the terminal | F12 or Alt+F12 |
| Run the file in the terminal | Shift+F10, on a Mac also Ctrl+R |

| Edit | |
| --- | --- |
| Next place with the same text | Mod+D |
| Comment the lines out, or in again | Mod+/ |
| Join lines | Ctrl+Shift+J |
| Undo | Mod+Z |
| Redo | Cmd+Shift+Z on a Mac, Ctrl+Y or Ctrl+Shift+Z elsewhere |
| Suggestions | Ctrl+Space |
| Fold a block, unfold it | Cmd+Alt+[ and ] on a Mac, Ctrl+Shift+[ and ] elsewhere |
| Fold all, unfold all | Ctrl+Alt+[ and ] |

The settings list many more, such as for moving lines and the cursor.

In a code file these keys come before the hotkeys of Obsidian that are the same: Mod+G finds the next match there, and opens the graph view elsewhere. A key that the editor does not have, such as Mod+P for the command palette, goes on to Obsidian.

### Change a shortcut

Open **Settings → another-notepad-pp → Keyboard shortcuts**. The page lists every command of the editor with its keys, in groups: code, the terminal, find and replace, editing, lines, deleting, moving the cursor, selecting, undo, folding, and the suggestions of autocompletion.

- The **+** next to a command waits for a key. Press it: a key that types text needs Ctrl, Alt, or Cmd with it. Escape or a click elsewhere stops waiting.
- A key that another command has moves to this one, and a notice tells you from which. Some keys do one thing or another by the moment: Escape closes the suggestions, then extra cursors, then the search bar. Giving such a key to another command takes it from all of them.
- The **x** on a key removes it.
- The round arrow, there once a command's keys have changed, puts back the ones it came with. **Restore all**, at the bottom of the page, does that for every command.

A change works at once in the files that are open. The keys are kept with the other settings of the plugin, so they reach your other devices if you sync those. A key with Ctrl/Cmd is Ctrl on Windows and Linux and Cmd on a Mac or an iPad.

The plugin's own commands in the command palette, such as **Create code file**, get their hotkeys in **Settings → Hotkeys**: search for "another-notepad-pp".

## On a phone or a tablet

Files open with a tap in the file explorer, as on a computer. Tap in the text to bring up the keyboard; the editor then fills the room above it.

While the keyboard is up, a row of keys sits right above it, for what a code editor needs and the keyboard of a phone hides behind one or two more taps or lacks:

- **Indent** and **Unindent**, as Tab and Shift+Tab
- **Arrows** that move the cursor by a character or a line. Hold one to keep moving.
- **Undo** and **Redo**
- The **symbols** of code, such as `{ }`, `( )`, `[ ]`, `< >`, `=`, `"`, `;`, `/`, `\`, `|`, and the backtick. Swipe the row sideways to see them all. A bracket or a quote comes with its closing one, as when typed.
- **Toggle comment**, in the language of the file
- **Find**, which opens the search bar
- At the right end, a key that **puts the keyboard down**

The keys keep the cursor where it is and the keyboard up. To hide the row, turn off **Toolbar above the keyboard** in the settings. On Android the row shows only with the keyboard of the screen, so a hardware keyboard does not bring it up.

### Choose the keys

Open **Settings → another-notepad-pp → Keys of the toolbar**, on the phone itself or on a computer. The page lists the keys in their order, from left to right:

- **Add a key** offers everything that the row does not have yet. Type to find an action, such as `word` for **Word left** and **Word right**, or a symbol. Type any other text, such as `=> ` or `console.log(`, and the last line of the list makes a key of it, which types that text. The new key comes first.
- Drag a key by its handle to move it (with a finger, hold the handle for a moment first). With a hardware keyboard, Alt+Up and Alt+Down move the key that has the focus.
- The **x** next to a key removes it. The key that puts the keyboard down always stays.
- **Original keys**, at the bottom of the page once you have changed something, puts back the keys that the row came with.

A change shows at once in the files that are open. The keys are kept with the other settings of the plugin, so they reach your other devices if you sync those.

The actions you can choose: indent, unindent, arrows, word left and right, start and end of the line, start and end of the file, undo, redo, toggle comment, select line, select all, select next occurrence, delete line, duplicate line, move line up and down, find, replace, previous and next match, fold, unfold, next and previous occurrence, definition, usages, structure, back, forward, select the symbol everywhere.

## Settings

They are under **Settings → another-notepad-pp**. A change works at once in the files that are open, except in the list of extensions: turn the plugin off and on after you changed it.

**Files**

| Setting | What it does | At first |
| --- | --- | --- |
| File extensions | The files that always [open here](#which-files-open-here), separated by commas, with or without the dot | `ts, js, json, html, css, xml, yaml, toml, py, rb, php, lua, sh, sql, c, cpp, go, java, rs` |
| Open every other file here | Takes in what neither Obsidian nor another plugin opens. A plugin that you turn on later still gets its extensions | On |
| Default folder | Where the command **Create code file** puts a file | The root of the vault |

**Look**

| Setting | What it does | At first |
| --- | --- | --- |
| Syntax theme | The colors of code: those of Obsidian, which go with your theme and with light and dark, or one of 45 themes, whose colors stay as they are | Obsidian |
| Font size | In pixels, from 5 to 30 | 14 |
| Font | A font that is installed on the device, or several, as in CSS: `'Fira Code', monospace` | The monospace font of Obsidian |
| Line numbers | | On |
| Code folding | The arrows that fold a block away | On |
| Indent guides | A thin line down each level of indentation | Off |
| Word wrap | A line that is too long goes on below | Off |

**Typing**

| Setting | What it does | At first |
| --- | --- | --- |
| Tab size | How many spaces Tab indents by: 2 or 4 | 4 |
| Keyboard shortcuts | [The keys of every command](#change-a-shortcut) | [These](#shortcuts) |

**Terminal,** on a computer only

| Setting | What it does | At first |
| --- | --- | --- |
| Shell on macOS, Windows, Linux | The command line that a new terminal starts, one for each system, so that synced settings fit all of them. For example `zsh -l`, `pwsh -NoLogo`, or `"C:\Program Files\Git\bin\bash.exe" -l` | `bash -l`, `powershell.exe -NoLogo`, `bash` |
| Folder of a new terminal | The vault, or the folder of the open file | The vault |
| Commands that run a file | A line for each language, such as `py: python3 {file}`. Several extensions are separated by commas | Python, JavaScript, TypeScript, shell, PowerShell, Go, Ruby, PHP, Lua, Java |

**Phone and tablet**

| Setting | What it does | At first |
| --- | --- | --- |
| Toolbar above the keyboard | [A row of keys](#on-a-phone-or-a-tablet) while you type | On |
| Keys of the toolbar | [Which keys](#choose-the-keys), and in which order | 40 keys |

## Languages

The extension of a file tells its language, or its name when it has none. A file of any other kind is plain text.

- **Web:** HTML with Vue and Svelte (`html` `htm` `vue` `svelte`), CSS with SCSS and Less (`css` `scss` `less`), JavaScript (`js` `mjs` `cjs` `jsx`), TypeScript (`ts` `mts` `cts` `tsx`), PHP (`php`)
- **Data and settings:** JSON (`json` `jsonc` `jsonl`), YAML (`yaml` `yml`), TOML (`toml`), XML (`xml` `xsd` `xsl`), SQL (`sql`)
- **Scripts:** Python (`py` `pyi` `pyw`), Ruby (`rb` `ruby`, `Gemfile`, `Rakefile`), Lua (`lua`), R (`r` `rmd`), shell (`sh` `bash` `zsh`), PowerShell (`ps1` `psm1`), Dockerfile (`Dockerfile`, `Containerfile`, `dockerfile`)
- **Compiled:** C and C++ (`c` `h` `cc` `cpp` `cxx` `hpp` `hxx`), C# (`cs` `csx`), Go (`go`), Java (`java`), Rust (`rs`), Swift (`swift`)

Obsidian keeps `md` for its notes and `svg` for its pictures.

## When something is wrong

**A file opens in another app.** Is **Open every other file here** on? Archives, office documents, and programs always go to another app.

**A file opens in another plugin.** That plugin has its extension. Put the extension on the list, turn it off in the other plugin if it is an option there, and turn this one off and on.

**The file explorer does not show a file.** Turn on **Detect all file extensions**, in **Settings → Files and links**.

**A notice says that files with some extensions stay with the view that has them.** Obsidian or another plugin had them first. The rest of the list works. Take those off the list, and the notice stays away.

**An extension that I took off the list still opens here.** Turn the plugin off and on. And with **Open every other file here** on, it goes on opening here when nothing else opens it.

**"... is not UTF-8 text, so it is not shown here."** The file is not text, or in an older encoding. **Open in another app** hands it on. Saved there as UTF-8, it opens here.

**Run the file says that a program is not found.** The command must be there on your computer. On Windows Python is often `python` or `py` instead of `python3`: change the line under **Commands that run a file**.

**On Windows, Korean, Japanese or Chinese text shows twice in the terminal.** Windows PowerShell 5.1 does so to text that its progress bar covered for a moment. `cls` clears it; PowerShell 7 (`pwsh`) as the shell is a newer program to try.
