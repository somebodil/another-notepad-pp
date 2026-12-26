// The commands for code, inside the desktop app of Obsidian on a vault made for the test.
// usage: node e2e/code.mjs <work dir> <folder with main.js, manifest.json, styles.css> <Obsidian program> <label> [cdp port]
import { ID, MOD, openObsidian, press, ready, sleep, tap, testVault } from "./obsidian.mjs";

const [work, pluginDir, obsidian, label, port] = process.argv.slice(2);
const t = testVault(work, label);
const { write, check, log, failures } = t;

write("app/main.py", "from tools import load_rows\n\nLIMIT = 3\n\ndef total(rows):\n    return sum(rows)\n\nclass Shop:\n    def open(self):\n        rows = load_rows('한글')\n        return total(rows) + LIMIT\n\nprint('ran', LIMIT)\n");
write("app/tools.py", "def load_rows(name):\n    print(name)\n    return [1, 2]\n");
write("far/tools.py", "def load_rows(name):\n    return []\n\ndef lonely():\n    pass\n");
write("app/node_modules/x/tools.py", "def load_rows():\n    pass\n");
write("plain.txt", "words words\n");
const app = openObsidian(t, { work, pluginDir, obsidian, port: Number(port ?? 9355) });

const STATE = `(() => {
  const view = app.workspace.getMostRecentLeaf(app.workspace.rootSplit)?.view, e = view?.editor;
  const sel = e?.state?.selection;
  const line = sel && e.state.doc.lineAt(sel.main.head);
  return {
    file: view?.file?.path ?? null, line: line?.number ?? null, column: line ? sel.main.head - line.from : null,
    cursors: sel?.ranges.length ?? 0, focus: !!e?.hasFocus,
    hits: [...document.querySelectorAll(".prompt .anpp-place")].map((h) => h.textContent), title: document.querySelector(".prompt input")?.placeholder ?? null,
    status: [...document.querySelectorAll(".status-bar-item")].map((s) => s.textContent).filter(Boolean),
  };
})()`;
let page;
const state = () => page.eval(STATE);
const type = (text) => page.send("Input.insertText", { text });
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
  const other = await page.eval(`(async () => {
    const leaf = app.workspace.getMostRecentLeaf();
    await leaf.openFile(app.vault.getAbstractFileByPath("plain.txt"));
    const shown = [...document.querySelectorAll(".status-bar-item")].map((s) => s.textContent);
    await leaf.openFile(app.vault.getAbstractFileByPath("app/main.py"));
    return shown;
  })()`);
  check("and those of another file that comes into the tab", other.includes("1:1") && !other.includes("11:23"), other);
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
  const mouse = (kind) => page.send("Input.dispatchMouseEvent", { type: kind, ...at, button: "left", clickCount: 1, modifiers: MOD === "Meta" ? 4 : 2 });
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
  await page.eval(`(async () => { await app.workspace.getLeaf("tab").openFile(app.vault.getAbstractFileByPath("app/main.py"), { active: true, eState: { line: 8, column: 8 } }); return true; })()`);
  await sleep(300);
  const named = await state();
  check("whoever opens a file can name the line and the column", named.file === "app/main.py" && named.line === 9 && named.column === 8 && named.focus, named);
};

try {
  page = await app.connect();
  await app.minimize(page, true);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  const on = await ready(page);
  check("the plugin runs", on.plugins.includes(ID), on);
  await symbols();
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
