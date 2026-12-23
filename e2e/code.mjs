// The commands for code and the terminal, inside the desktop app of Obsidian on a vault made for the test.
// usage: node e2e/code.mjs <work dir> <folder with main.js, manifest.json, styles.css> <Obsidian program> <label> [cdp port]
import { join } from "node:path";
import { ID, openObsidian, ready, sleep, tap, testVault } from "./obsidian.mjs";

const [work, pluginDir, obsidian, label, port] = process.argv.slice(2);
const t = testVault(work, label);
const { write, bytesOf, check, log, failures } = t;
const WINDOWS = process.platform === "win32", MAC = process.platform === "darwin";
const MOD = MAC ? "Meta" : "Ctrl";

write("app/main.py", "from tools import load_rows\n\nLIMIT = 3\n\ndef total(rows):\n    return sum(rows)\n\nclass Shop:\n    def open(self):\n        rows = load_rows('한글')\n        return total(rows) + LIMIT\n\nprint('ran', LIMIT)\n");
write("app/tools.py", "def load_rows(name):\n    print(name)\n    return [1, 2]\n");
write("far/tools.py", "def load_rows(name):\n    return []\n\ndef lonely():\n    pass\n");
write("app/use.js", "const a = 1;\nconsole.log('js ran', a);\n");
write("app/node_modules/x/tools.py", "def load_rows():\n    pass\n");
write("note.md", "# Note\n");
write("plain.txt", "words words\n");
const app = openObsidian(t, { work, pluginDir, obsidian, port: Number(port ?? 9355) });

const CODES = { F6: 117, F7: 118, F10: 121, F12: 123, Enter: 13, ArrowLeft: 37, ArrowRight: 39, Escape: 27, b: 66, c: 67, p: 80 };
const press = async (page, key, mods = []) => {
  const modifiers = mods.reduce((sum, mod) => sum | { Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 }[mod], 0);
  const event = { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: CODES[key], modifiers };
  const text = key === "Enter" ? "\r" : "";
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, text, unmodifiedText: key.length === 1 ? key : text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await sleep(200);
};
const TERMINALS = `app.workspace.getLeavesOfType("${ID}-terminal")`;
const STATE = `(() => {
  const view = app.plugins.plugins["${ID}"]?.main.get()?.view, e = view?.editor;
  const sel = e?.state?.selection;
  const line = sel && e.state.doc.lineAt(sel.main.head);
  return {
    file: view?.file?.path ?? null, line: line?.number ?? null, column: line ? sel.main.head - line.from : null,
    cursors: sel?.ranges.length ?? 0, focus: !!e?.hasFocus,
    hits: [...document.querySelectorAll(".prompt .anpp-place")].map((h) => h.textContent), title: document.querySelector(".prompt input")?.placeholder ?? null,
    terminals: ${TERMINALS}.length, inTerminal: !!document.activeElement?.closest(".anpp-terminal"),
    status: [...document.querySelectorAll(".status-bar-item")].map((s) => s.textContent).filter(Boolean),
  };
})()`;
// What the last terminal shows, without the empty lines and the spaces that Windows fills a line with
const SCREEN = `(() => {
  const terminal = ${TERMINALS}.at(-1)?.view?.session?.terminal;
  if (!terminal) return null;
  const buffer = terminal.buffer.active, lines = [];
  for (let y = 0; y < buffer.length; y++) lines.push(buffer.getLine(y).translateToString(true).trimEnd());
  return { text: lines.filter(Boolean).join("\\n"), columns: terminal.cols, rows: terminal.rows, font: terminal.options.fontSize, background: terminal.options.theme.background };
})()`;

let page;
const state = () => page.eval(STATE);
const screen = () => page.eval(SCREEN);
const type = (text) => page.send("Input.insertText", { text });
const enter = async (line) => { await type(line); await press(page, "Enter"); };
const shows = async (what, times = 100) => {
  let last;
  for (let i = 0; i < times; i++) {
    last = await screen();
    if (last && what.test(last.text)) return last;
    await sleep(100);
  }
  return { missing: String(what), ...last };
};
const put = (line, column) => page.eval(`(() => { app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.goTo(${line - 1}, ${column}); return true; })()`);

const symbols = async () => {
  await tap(page, "app/main.py");
  await put(5, 11);
  await press(page, "F7");
  const next = await state();
  await press(page, "F7", ["Shift"]);
  await press(page, "F7", ["Shift"]);
  const round = await state();
  check("F7 goes to the next occurrence of the symbol, and Shift+F7 back and round the start", next.line === 6 && next.column === 16 && round.line === 11 && round.column === 22, { next, round });
  check("the status bar shows the line and the column", round.status.includes("11:23"), round.status);
  await put(3, 2);
  await press(page, "F6", ["Shift"]);
  const all = await state();
  await type("MOST");
  const renamed = await page.eval(`app.workspace.getMostRecentLeaf().view.editor.state.doc.toString().split("MOST").length - 1`);
  await page.eval(`(() => { const e = app.workspace.getMostRecentLeaf().view.editor; const d = e.state.doc.toString().split("MOST").join("LIMIT"); e.dispatch({ changes: { from: 0, to: e.state.doc.length, insert: d } }); return true; })()`);
  check("Shift+F6 selects the symbol everywhere, and typing renames it", all.cursors === 3 && renamed === 3, { all, renamed });

  await put(11, 17);
  await press(page, "b", [MOD]);
  const definition = await state();
  check(`${MOD}+B goes to the definition in the file`, definition.file === "app/main.py" && definition.line === 5 && definition.column === 4, definition);
  await press(page, "b", [MOD]);
  const usages = await state();
  check(`on the definition, ${MOD}+B shows the usages`, usages.title === "Usages of total: 2" && usages.hits.length === 2 && usages.hits[1].includes("return total(rows) + LIMIT") && usages.hits[1].includes("app/main.py:11"), usages);
  await press(page, "Escape");
  await press(page, "ArrowLeft", [MOD, "Alt"]);
  const back = await state();
  await press(page, "ArrowRight", [MOD, "Alt"]);
  const forward = await state();
  check("back goes to where the jump started, and forward again", back.line === 11 && back.column === 17 && forward.line === 5, { back, forward });

  // The file explorer reveals a file, and takes the active tab but not the focus (a frame later: in a slow
  // moment also after the file has opened)
  await put(11, 17);
  const taken = await page.eval(`(async () => { app.workspace.getLeavesOfType("file-explorer")[0].view.revealInFolder(app.vault.getAbstractFileByPath("app/main.py")); await new Promise((r) => setTimeout(r, 300)); return { active: app.workspace.activeLeaf.view.getViewType(), focus: app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.editor.hasFocus }; })()`);
  await press(page, "b", [MOD]);
  const revealed = await state();
  check(`${MOD}+B still goes to the definition after the file explorer has revealed a file`, taken.active === ID && taken.focus && revealed.line === 5, { taken, revealed });
  await page.eval(`(() => { app.workspace.setActiveLeaf(app.workspace.getLeavesOfType("file-explorer")[0], { focus: true }); return true; })()`);
  await sleep(200);
  const away = await page.eval(`app.workspace.activeLeaf.view.getViewType()`);
  check("a tab that takes the focus as well stays the active one", away === "file-explorer", away);

  await put(10, 17);
  await press(page, "b", [MOD]);
  await sleep(500);
  const two = await state();
  check("a symbol defined in two other files: both to choose from, the near one first, none of node_modules", two.hits.length === 2 && two.hits[0].includes("app/tools.py:1") && two.hits[1].includes("far/tools.py:1"), two);
  await press(page, "Enter");
  await sleep(500);
  const chosen = await state();
  check("the one chosen opens at its line, with the focus", chosen.file === "app/tools.py" && chosen.line === 1 && chosen.column === 4 && chosen.focus, chosen);
  await press(page, "ArrowLeft", [MOD, "Alt"]);
  await sleep(300);
  const home = await state();
  check("back goes to the other file again, in its tab", home.file === "app/main.py" && home.line === 10, home);
  await press(page, "F7", ["Alt"]);
  await sleep(400);
  const found = await state();
  check("Alt+F7 finds the usages in all files, those of the file first", found.title === "Usages of load_rows: 4" && found.hits[0].includes("app/main.py:1") && found.hits.at(-1).includes("far/tools.py:1"), found);
  await type("한글");
  await sleep(200);
  const filtered = await state();
  check("typing narrows the list", filtered.hits.length === 1 && filtered.hits[0].includes("app/main.py:10"), filtered.hits);
  await press(page, "Escape");
  await press(page, "F12", [MOD]);
  const structure = await state();
  check(`${MOD}+F12 shows the structure of the file`, structure.hits.length === 4 && ["LIMIT = 3", "def total", "class Shop", "def open"].every((d, i) => structure.hits[i].startsWith(d)), structure);
  await press(page, "Escape");

  // Ctrl or Cmd and a click
  const at = await page.eval(`(() => { const e = app.workspace.getMostRecentLeaf().view.editor; const c = e.coordsAtPos(e.state.doc.line(11).from + 17); return { x: c.left + 3, y: (c.top + c.bottom) / 2 }; })()`);
  const mouse = (kind) => page.send("Input.dispatchMouseEvent", { type: kind, ...at, button: "left", clickCount: 1, modifiers: MAC ? 4 : 2 });
  await mouse("mousePressed");
  await mouse("mouseReleased");
  await sleep(400);
  const clicked = await state();
  check(`${MOD}+click goes to the definition, with one cursor`, clicked.line === 5 && clicked.cursors === 1, clicked);
  const words = await page.eval(`(async () => {
    const view = app.workspace.getMostRecentLeaf().view, e = view.editor;
    const of = (e) => e.state.languageDataAt("autocomplete", 0).length;
    const code = of(e);
    await app.workspace.getLeaf("tab").openFile(app.vault.getAbstractFileByPath("plain.txt"));
    const plain = of(app.workspace.getMostRecentLeaf().view.editor);
    app.workspace.getMostRecentLeaf().detach();
    return { code, plain };
  })()`);
  check("the words of a file are suggested in code, and not in plain text", words.code > 0 && words.plain === 0, words);
};

const terminal = async () => {
  await tap(page, "app/main.py");
  await put(1, 0);
  const before = Date.now();
  await press(page, "F12");
  const first = await shows(WINDOWS ? /PS .*>/ : /[$%#]/, 200);
  const opened = await state();
  const place = await page.eval(`(() => { const r = ${TERMINALS}[0].view.containerEl.getBoundingClientRect(), all = app.workspace.rootSplit.containerEl.getBoundingClientRect(); return { below: r.top > all.top + all.height / 3, part: r.height / all.height }; })()`);
  log("terminal ready after", Date.now() - before, "ms");
  check("F12 opens a terminal below, a third of the height, with the focus", opened.terminals === 1 && opened.inTerminal && place.below && place.part > 0.2 && place.part < 0.5 && !first.missing, { opened, place, first });
  await enter("echo 'a한글b' $(1+1)".replace("$(1+1)", WINDOWS ? "$(1+1)" : "$((1+1))"));
  const echoed = await shows(WINDOWS ? /\na한글b\n2/ : /\na한글b 2/);
  check("what is typed runs, Korean too", !echoed.missing, echoed);
  await enter(WINDOWS ? "cls; $Host.UI.RawUI.WindowSize.Width; (Get-Location).Path" : "stty size; pwd");
  const size = await shows(WINDOWS ? new RegExp(`(^|\n)${echoed.columns}\n.*vault`) : new RegExp(`\n${echoed.rows} ${echoed.columns}\n.*vault`));
  check("the shell knows the size of its terminal, and starts in the vault", !size.missing, size);
  await enter(WINDOWS ? "ping -n 60 127.0.0.1" : "sleep 60; echo not-stopped");
  await sleep(1500);
  await press(page, "c", ["Ctrl"]);
  await sleep(500);
  await enter("echo st'opp'ed");
  const stopped = await shows(/\nstopped/);
  check("Ctrl+C stops what runs", !stopped.missing && !/\nnot-stopped/.test(stopped.text), stopped);
  await press(page, "p", ["Ctrl"]);
  const palette = await state();
  check("Ctrl+P goes to the shell, not to Obsidian", palette.title === null && palette.inTerminal, palette);
  await press(page, "c", ["Ctrl"]);

  await press(page, "F12");
  const hidden = await state();
  check("F12 in the terminal hides it, back in the editor", hidden.terminals === 0 && hidden.focus && hidden.file === "app/main.py", hidden);
  await press(page, "F12");
  await sleep(300);
  const again = await shows(/\nstopped/);
  const shown = await state();
  check("F12 shows the same shell again, with what it had", shown.terminals === 1 && shown.inTerminal && !again.missing, { shown, again });

  // Another size of the pane
  await page.eval(`(async () => { ${TERMINALS}[0].parent.setDimension(60); app.workspace.onLayoutChange?.(); window.dispatchEvent(new Event("resize")); await new Promise((r) => setTimeout(r, 500)); return true; })()`);
  await enter(WINDOWS ? "cls; $Host.UI.RawUI.WindowSize.Height" : "clear; stty size");
  await sleep(800);
  const taller = await screen();
  check("a higher pane has more rows, and the shell knows", taller.rows > size.rows && new RegExp(`(^|\n)${taller.rows}\\b`).test(taller.text), taller);

  // A place that a program prints is a link
  await enter(WINDOWS ? "cls; echo 'app/tools.py:3:5 한글 app/main.py:8'" : "clear; echo 'app/tools.py:3:5 한글 app/main.py:8'");
  await sleep(800);
  const links = await page.eval(`(() => {
    const session = ${TERMINALS}[0].view.session, buffer = session.terminal.buffer.active;
    let row = 0;
    for (let y = 0; y < buffer.length; y++) if (buffer.getLine(y).translateToString(true).startsWith("app/tools.py:3:5")) row = y + 1;
    const links = session.linksOn(row);
    window.__link = links[1];
    return links.map((l) => [l.text, l.range.start.x, l.range.end.x]);
  })()`);
  check("places of files are links, also after Korean", JSON.stringify(links) === JSON.stringify([["app/tools.py:3:5", 1, 16], ["app/main.py:8", 23, 35]]), links);
  await page.eval(`(() => { window.__link.activate(); return true; })()`);
  await sleep(500);
  const linked = await state();
  check("a link opens the file above at its line", linked.file === "app/main.py" && linked.line === 8 && linked.focus, linked);

  // Runs the file, saved before
  await tap(page, "app/use.js");
  await page.eval(`(() => { const e = app.workspace.getMostRecentLeaf().view.editor; e.dispatch({ changes: { from: 10, to: 11, insert: "42" } }); e.focus(); return true; })()`);
  await press(page, "F10", ["Shift"]);
  const ran = await shows(/\njs ran 42/, 150);
  check("Shift+F10 saves the file and runs it in the terminal", !ran.missing && bytesOf("app/use.js").toString().includes("a = 42"), ran);
  await tap(page, "plain.txt");
  await press(page, "F10", ["Shift"]);
  await sleep(300);
  const notice = await page.eval(`[...document.querySelectorAll(".notice")].map((n) => n.textContent).pop() ?? null`);
  check("a file that no command runs says so", notice?.includes("No command runs a .txt file"), notice);

  await page.eval(`(async () => { await app.commands.executeCommandById("${ID}:new-terminal"); return true; })()`);
  await sleep(1500);
  const two = await state();
  check("a new terminal opens in a tab beside the first", two.terminals === 2 && await page.eval(`${TERMINALS}[0].parent === ${TERMINALS}[1].parent`), two);
  await shows(WINDOWS ? /PS .*>/ : /[$%#]/, 200);
  await press(page, "F12");
  const none = await state();
  await press(page, "F12");
  await sleep(500);
  const both = await state();
  check("F12 hides both and shows both", none.terminals === 0 && both.terminals === 2 && both.inTerminal, { none, both });
  await enter("exit");
  for (let i = 0; i < 50 && (await state()).terminals !== 1; i++) await sleep(100);
  check("a shell that ends takes its tab along", (await state()).terminals === 1, await state());
  await page.eval(`(() => { app.workspace.setActiveLeaf(${TERMINALS}[0], { focus: true }); return true; })()`);
  await enter("exit 7");
  const failed = await shows(/ended with code 7/);
  check("one that ends badly stays, and says so", !failed.missing, failed);
  await tap(page, "app/use.js");
  await press(page, "F10", ["Shift"]);
  // A new console of Windows clears the screen first
  const rerun = await shows(WINDOWS ? /^(?![^]*code 7)[^]*\njs ran 42/ : /code 7[^]*\njs ran 42/, 200);
  check("a file run in a terminal whose shell has ended starts it again", !rerun.missing, rerun);
  await enter("exit 7");
  await shows(WINDOWS ? /code 7/ : /code 7[^]*code 7/);
  await press(page, "Enter");
  await enter("echo ba'ck'");
  const restarted = await shows(/\nback/, 200);
  check("Enter starts it again", !restarted.missing, restarted);

  // Settings
  await page.eval(`(async () => { const p = app.plugins.plugins["${ID}"]; await p.changeSettings({ fontSize: 20, shortcuts: { terminal: ["F9"] } }); return true; })()`);
  const larger = await screen();
  await press(page, "F12");
  const still = await state();
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "F9", code: "F9", windowsVirtualKeyCode: 120 });
  await sleep(300);
  const moved = await state();
  check("the font follows the settings, and another key for the terminal takes over at once", larger.font === 20 && still.terminals === 1 && moved.terminals === 0, { larger, still, moved });
  await page.eval(`(async () => { const p = app.plugins.plugins["${ID}"]; await p.changeSettings({ fontSize: 14, shortcuts: {} }); return true; })()`);
  await tap(page, "note.md");
  await press(page, "F12");
  await sleep(300);
  const fromNote = await state();
  check("F12 works from a note, too", fromNote.terminals === 1 && fromNote.inTerminal, fromNote);
  check("the terminal has the colors of the theme, also when they were set while it was hidden", (await screen()).background === (await page.eval(`getComputedStyle(document.body).backgroundColor`)), await screen());
  // Another theme, while the terminal is open: colours and text of each kind, to be looked at
  await enter(WINDOWS ? "cls; 1..7 | % { \"$([char]27)[3${_}mcolour $_$([char]27)[0m  $([char]27)[9${_}mbright $_$([char]27)[0m  $([char]27)[4${_}m back $([char]27)[0m\" }" : "clear; for i in 1 2 3 4 5 6 7; do printf '\\033[3%dmcolour %d\\033[0m  \\033[9%dmbright %d\\033[0m  \\033[4%dm back \\033[0m\\n' $i $i $i $i $i; done; ls -l");
  await sleep(1500);
  for (const theme of ["obsidian", "moonstone"]) {
    const look = await page.eval(`(async () => { app.changeTheme("${theme}"); await new Promise((r) => setTimeout(r, 600)); return { dark: document.body.classList.contains("theme-dark"), page: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.body).color }; })()`);
    const colors = await page.eval(`(() => { const t = ${TERMINALS}[0].view.session.terminal.options.theme; return { page: t.background, text: t.foreground }; })()`);
    check(`the open terminal takes over the ${look.dark ? "dark" : "light"} theme at once`, look.dark === (theme === "obsidian") && colors.page === look.page && colors.text === look.text, { look, colors });
    await page.screenshot(join(work, `terminal-${look.dark ? "dark" : "light"}.png`));
  }

  await page.eval(`(() => { ${TERMINALS}[0].view.session.focus(); return true; })()`);
  await press(page, "F12");
  const other = await page.eval(`(async () => { app.changeTheme("obsidian"); await new Promise((r) => setTimeout(r, 600)); return getComputedStyle(document.body).backgroundColor; })()`);
  await press(page, "F12");
  await sleep(300);
  const recoloured = await screen();
  check("a theme changed while the terminal was hidden is there when it shows again", recoloured.background === other, { other, recoloured });

  // Closed by its tab, and with the plugin, the shells end
  const pids = await page.eval(`app.plugins.plugins["${ID}"].terminals.sessions.map((s) => s.shell.process.pid)`);
  await page.eval(`(async () => { await app.plugins.disablePlugin("${ID}"); return true; })()`);
  await sleep(2500);
  const alive = pids.filter((pid) => { try { process.kill(pid, 0); return true; } catch { return false; } });
  check("turned off, the plugin leaves no shell behind", pids.length === 1 && alive.length === 0, { pids, alive });
};

try {
  page = await app.connect();
  await app.minimize(page, true);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  const on = await ready(page);
  check("the plugin runs", on.plugins.includes(ID), on);
  await symbols();
  await terminal();
  const errors = await page.eval(`window.__errors`);
  check("no error on the page", errors.length === 0, errors);
} catch (error) {
  failures.push(String(error));
  log("FAIL", error);
} finally {
  page?.close();
  app.stop();
}
log(failures.length === 0 ? "ALL OK" : `${failures.length} FAILED`);
process.exit(failures.length === 0 ? 0 : 1);
