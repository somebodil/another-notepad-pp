// Runs the plugin inside a real Obsidian (desktop, then its mobile emulation) on a vault made for the test.
// usage: node e2e/desktop.mjs <work dir> <folder with main.js, manifest.json, styles.css> <Obsidian program> <label> [cdp port]
import { join } from "node:path";
import { ID, VIEW, drag, openObsidian, ready, sleep, tap, testVault } from "./obsidian.mjs";

const [work, pluginDir, obsidian, label, port] = process.argv.slice(2);
const t = testVault(work, label);
const { write, bytesOf, check, log, failures } = t;

const BLOB = Buffer.from([0x00, 0x01, 0x02, 0x00, 0xff, 0x10, 0x00]);
// "한글" in EUC-KR: no NUL byte, but not UTF-8
const EUC_KR = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb, 0x2c, 0x31, 0x0a]);
write("README.md", "# Test\n");
write("code/a.py", "print('hi')\n");
write("notes.txt", "plain text\n");
write("Dockerfile", "FROM alpine\nRUN echo hi\n");
write("data.weird", "some text\n");
write("tool.py", "x\n");
write("code/b.go", "package main\n\nfunc main() {}\n");
write("keys.txt", "one one one\n");
write("bar.txt", "cat Cat cats Catalog cut\n");
write("blob.dat", BLOB);
write("old.csv", EUC_KR);
write("pack.zip", Buffer.from("PK\x03\x04\x00\x00", "binary"));
write("media/pic.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));
const app = openObsidian(t, { work, pluginDir, obsidian, port: Number(port ?? 9351) });

const scenario = async (page, where) => {
  const before = { blob: bytesOf("blob.dat"), euc: bytesOf("old.csv") };
  const py = await tap(page, "code/a.py");
  check(`${where}: a .py file opens in the code editor`, py.type === VIEW && py.file === "code/a.py" && py.text?.includes("print('hi')") && py.handed.length === 0, py);
  const txt = await tap(page, "notes.txt");
  check(`${where}: a .txt file, which no view opens, opens in the code editor and not in another app`, txt.type === VIEW && txt.file === "notes.txt" && txt.text?.includes("plain text") && txt.editors === 1 && txt.handed.length === 0, txt);
  const weird = await tap(page, "data.weird");
  check(`${where}: a file of an extension nobody knows opens in the code editor`, weird.type === VIEW && weird.text?.includes("some text") && weird.handed.length === 0, weird);
  const docker = await tap(page, "Dockerfile");
  check(`${where}: a file without an extension opens in the code editor, coloured by its name`, docker.type === VIEW && docker.text?.includes("FROM alpine") && docker.keyword && docker.handed.length === 0, docker);
  // A language is made when a file of it first opens: still before the editor is first drawn with the file
  // (a minimized window draws no frame: there, by the next task)
  const first = await page.eval(`(async () => {
    const proto = Object.getPrototypeOf(app.workspace.getLeavesOfType("${VIEW}")[0].view);
    const own = proto.setViewData;
    const frames = [], tasks = [];
    proto.setViewData = function (data, clear) {
      own.call(this, data, clear);
      const coloured = () => !!this.contentEl.querySelector(".cm-line span[class]");
      requestAnimationFrame(() => frames.push(coloured()));
      setTimeout(() => tasks.push(coloured()));
    };
    try {
      await app.workspace.getLeaf("tab").openFile(app.vault.getAbstractFileByPath("code/b.go"));
      await new Promise((r) => setTimeout(r, 300));
    } finally {
      proto.setViewData = own;
    }
    return { frames, tasks };
  })()`);
  check(`${where}: a file of a language not yet made is coloured in the first frame drawn`, first.tasks.length > 0 && first.tasks.every(Boolean) && first.frames.every(Boolean), first);
  // Settings that do not change keep what they make: a step of zoom leaves the gutters alone
  const kept = await page.eval(`(async () => {
    const view = app.workspace.getMostRecentLeaf().view, plugin = app.plugins.plugins["${ID}"];
    const gutters = view.contentEl.querySelector(".cm-gutters"), size = plugin.settings.fontSize;
    plugin.zoom(1);
    await new Promise((r) => setTimeout(r, 100));
    const font = getComputedStyle(view.contentEl.querySelector(".cm-content")).fontSize;
    plugin.zoom(-1);
    return { same: gutters === view.contentEl.querySelector(".cm-gutters") && gutters.isConnected, font, size, now: plugin.settings.fontSize };
  })()`);
  check(`${where}: a step of zoom changes the font and leaves the gutters as they are`, kept.same && kept.font === (kept.size + 1) + "px" && kept.now === kept.size, kept);
  const zip = await tap(page, "pack.zip");
  check(`${where}: an archive still goes to another app`, zip.handed.includes("pack.zip") && zip.file !== "pack.zip", zip);
  const md = await tap(page, "README.md");
  check(`${where}: a note still opens as a note`, md.type === "markdown" && md.handed.length === 0, md);
  const png = await tap(page, "media/pic.png");
  check(`${where}: a picture still opens as a picture`, png.type === "image" && png.handed.length === 0, png);

  const blob = await tap(page, "blob.dat");
  check(`${where}: a binary file of an unknown extension is not shown, and says so`, blob.type === VIEW && blob.notText?.includes("not UTF-8 text") && blob.text === null && blob.editors === 1 && blob.handed.length === 0, blob);
  const button = await page.eval(`(async () => {
    window.__handed = [];
    const view = app.workspace.getMostRecentLeaf()?.view;
    const b = view?.contentEl?.querySelector(".anpp-not-text button");
    b?.click();
    await new Promise((r) => setTimeout(r, 200));
    return { label: b?.textContent ?? null, handed: [...window.__handed] };
  })()`);
  check(`${where}: its button hands it to another app`, button.label === "Open in another app" && button.handed.includes("blob.dat"), button);
  const euc = await tap(page, "old.csv");
  check(`${where}: a text that is not UTF-8 (EUC-KR) is not shown either`, euc.type === VIEW && euc.notText !== null && euc.text === null, euc);
  const back = await tap(page, "data.weird");
  check(`${where}: the next text file in the same tab shows its editor again, without the message`, back.text?.includes("some text") && back.notText === null && back.editors === 1, back);
  // The tab goes on to another file, and then is closed: neither writes over the two
  await tap(page, "notes.txt");
  await page.eval(`(async () => { app.workspace.getMostRecentLeaf()?.detach(); await new Promise((r) => setTimeout(r, 300)); return true; })()`);
  await sleep(2500);
  check(`${where}: neither file that is not text was written`, bytesOf("blob.dat").equals(before.blob) && bytesOf("old.csv").equals(before.euc), { blob: [...bytesOf("blob.dat")], euc: [...bytesOf("old.csv")] });
};

// The keys of the toolbar, chosen in the settings as a person does: the page of the keys, its rows, and the
// dialog that adds one. The keys are the original ones again at the end.
const toolbarSettings = async (page, where, touch) => {
  await page.eval(`(() => {
    const until = async (what, of) => {
      for (let i = 0; i < 200; i++) {
        const got = of();
        if (got) return got;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error("no " + what);
    };
    const all = (css, el = document) => [...el.querySelectorAll(css)];
    const modal = () => all(".modal-container").pop();
    const page = () => all(".setting-page-content").pop();
    const name = (row) => row.querySelector(".setting-item-name").textContent;
    window.__s = {
      until, all, modal,
      keys: () => app.plugins.plugins["${ID}"].settings.toolbarKeys.map((k) => k.action ?? k.text),
      rows: () => all(".mod-list .setting-items > .setting-item:not(.mod-empty-state)", page()),
      names: () => __s.rows().map(name),
      async open() {
        app.setting.open();
        app.setting.openTabById("${ID}");
        (await until("page of the keys", () => all(".setting-item").find((row) => name(row) === "Keys of the toolbar"))).click();
        await until("rows of the keys", () => page() && __s.rows().length > 0);
      },
      // Waits for the settings to change, and for the page to show them
      async after(act) {
        const before = app.plugins.plugins["${ID}"].settings;
        act();
        await until("change", () => app.plugins.plugins["${ID}"].settings !== before && __s.rows().length === __s.keys().length);
        return __s.keys();
      },
      async find(query) {
        const open = modal();
        all(".setting-item", page()).find((row) => name(row) === "Add a key").click();
        const input = await until("dialog", () => modal() !== open && modal().querySelector("input.prompt-input"));
        input.value = query;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 100));
        return all(".suggestion-item", modal());
      },
    };
    return true;
  })()`);
  const opened = await page.eval(`(async () => { await __s.open(); return { keys: __s.keys(), names: __s.names(), icons: __s.rows().filter((row) => row.querySelector(".setting-item-icon svg")).length }; })()`);
  check(`${where}: the settings show the 40 keys of the toolbar in their order, ten of them with their icons`, opened.keys.length === 40 && opened.names.length === 40 && opened.names[0] === "Indent" && opened.names[8] === "{" && opened.names[39] === "Find" && opened.icons === 10, opened);
  if (touch) await page.screenshot(join(work, `${where}-toolbar-settings.png`));
  const offered = await page.eval(`(async () => { const rows = await __s.find(""); const out = { names: rows.map((r) => r.textContent), icons: rows.filter((r) => r.querySelector("svg")).length }; document.querySelector(".prompt-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return out; })()`);
  check(`${where}: the dialog offers the actions that the toolbar does not have, each with an icon`, offered.names.length === 26 && offered.icons === 26 && offered.names.includes("Word left") && offered.names.includes("Replace") && !offered.names.includes("Undo"), offered);
  await page.eval(`(async () => { __s.modal()?.querySelector(".prompt") && __s.modal().querySelector(".modal-bg")?.click(); await __s.until("end of the dialog", () => !document.querySelector(".prompt")); return true; })()`);
  const added = await page.eval(`(async () => { const rows = await __s.find("word right"); return __s.after(() => rows[0].click()); })()`);
  check(`${where}: an action added comes first`, added.length === 41 && added[0] === "word-right" && added[1] === "indent", added);
  const typed = await page.eval(`(async () => {
    const rows = await __s.find("=> ");
    const last = rows.at(-1).textContent;
    return { last, keys: await __s.after(() => rows.at(-1).click()) };
  })()`);
  check(`${where}: text typed into the dialog becomes a key, with its space`, typed.last === "A key that types => " && typed.keys.length === 42 && typed.keys[0] === "=> ", typed);
  const twice = await page.eval(`(async () => { const rows = (await __s.find("=> ")).map((r) => r.textContent); __s.modal().querySelector(".modal-bg").click(); await __s.until("end of the dialog", () => !document.querySelector(".prompt")); return rows; })()`);
  check(`${where}: a text that the toolbar has already is not offered again`, !twice.some((row) => row.startsWith("A key that types")), twice);
  const moved = await page.eval(`(async () => __s.after(() => { const row = __s.rows()[0]; row.focus(); row.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true })); }))()`);
  check(`${where}: a key moves down by one`, moved[0] === "word-right" && moved[1] === "=> " && moved[2] === "indent" && moved.length === 42, moved);
  if (touch) {
    const handle = (index) => page.eval(`(() => { const r = __s.rows()[${index}].querySelector(".mod-drag-handle").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await drag(page, await handle(0), await handle(3));
    const down = await page.eval(`__s.keys()`);
    await drag(page, await handle(3), await handle(0));
    const up = await page.eval(`__s.keys()`);
    check(`${where}: a finger drags a key down and up again by its handle`, down.slice(0, 4).join() === "=> ,indent,unindent,word-right" && up.join() === moved.join(), { down: down.slice(0, 5), up: up.slice(0, 5) });
  }
  const removed = await page.eval(`(async () => __s.after(() => __s.rows()[2].querySelector(".lucide-x").closest(".clickable-icon").click()))()`);
  check(`${where}: a key is removed`, removed.length === 41 && !removed.includes("indent") && removed[2] === "unindent", removed);
  const quick = await page.eval(`(async () => __s.after(() => { for (let i = 0; i < 3; i++) __s.rows()[2].querySelector(".lucide-x").closest(".clickable-icon").click(); }))()`);
  check(`${where}: three keys removed one right after the other are all gone`, quick.length === 38 && !["unindent", "left", "right"].some((k) => quick.includes(k)), quick);
  await sleep(300);
  const saved = JSON.parse(bytesOf(`.obsidian/plugins/${ID}/data.json`).toString()).toolbarKeys;
  check(`${where}: the keys are saved`, JSON.stringify(saved.slice(0, 3)) === JSON.stringify([{ action: "word-right" }, { text: "=> " }, { action: "up" }]) && saved.length === 38, saved.slice(0, 5));
  const restored = await page.eval(`(async () => {
    const button = await __s.until("button", () => __s.all(".setting-page-content button").find((b) => b.textContent === "Restore" && b.isShown()));
    const keys = await __s.after(() => button.click());
    await new Promise((r) => setTimeout(r, 100));
    const gone = !__s.all(".setting-page-content button").some((b) => b.textContent === "Restore" && b.isShown());
    app.setting.close();
    return { keys, gone };
  })()`);
  check(`${where}: the original keys come back, and the button for it goes`, restored.gone && JSON.stringify(restored.keys) === JSON.stringify(opened.keys), restored);
};

// Keys pressed as a keyboard does (through the debugging port, so that they pass Obsidian's own handling of
// keys first): the shortcuts of the editor, of its find and replace bar, and changed in the settings
const MOD = process.platform === "darwin" ? "Meta" : "Ctrl";
const KEYS = { f: 70, r: 82, g: 71, d: 68, p: 80, h: 72, e: 69, z: 90, Escape: 27, ArrowRight: 39, F3: 114 };
const press = async (page, key, mods = []) => {
  const modifiers = mods.reduce((sum, mod) => sum | { Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 }[mod], 0);
  const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
  // With its character: on a Mac a key that the page leaves goes on to the menus, where a key without one
  // would be taken for the empty shortcut of About Obsidian
  const event = { key, code, windowsVirtualKeyCode: KEYS[key], unmodifiedText: key.length === 1 ? key : "", modifiers };
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await sleep(150);
};
const FOCUS = `(() => {
  const view = app.workspace.getMostRecentLeaf().view, e = view.editor, active = document.activeElement;
  return {
    bar: !!view.contentEl.querySelector(".anpp-search"),
    field: active?.getAttribute("placeholder") ?? (e.hasFocus ? "editor" : active?.className ?? null),
    ranges: e.state.selection.ranges.map((r) => [r.from, r.to]),
    doc: e.state.doc.toString(),
    palette: !!document.querySelector(".prompt"),
  };
})()`;

const keys = async (page, where) => {
  // A minimized window takes no keys: drawn, clear as glass
  await app.minimize(page, true);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await tap(page, "keys.txt");
  const now = () => page.eval(FOCUS);
  const start = () => page.eval(`(() => { const e = app.workspace.getMostRecentLeaf().view.editor; e.focus(); e.dispatch({ selection: { anchor: 1 } }); return true; })()`);
  await start();
  await press(page, "f", [MOD]);
  const find = await now();
  check(`${where}: ${MOD}+F opens find, with the cursor in its field`, find.bar && find.field === "Find", find);
  await press(page, "Escape");
  const closed = await now();
  check(`${where}: Escape closes it, back in the editor`, !closed.bar && closed.field === "editor", closed);
  await press(page, "r", [MOD]);
  const replace = await now();
  check(`${where}: ${MOD}+R opens replace, with the cursor in its field`, replace.bar && replace.field === "Replace", replace);
  await press(page, "f", [MOD]);
  const back = await now();
  check(`${where}: in the bar, ${MOD}+F goes to the find field`, back.bar && back.field === "Find", back);
  await page.send("Input.insertText", { text: "one" });
  await sleep(150);
  await press(page, "g", [MOD]);
  const next = await now();
  await press(page, "g", [MOD]);
  const after = await now();
  check(`${where}: in the bar, ${MOD}+G goes from match to match`, next.field === "Find" && JSON.stringify(next.ranges) === "[[4,7]]" && JSON.stringify(after.ranges) === "[[8,11]]", { next, after });
  await press(page, "z", [MOD]);
  const undoInField = await now();
  check(`${where}: in the bar, ${MOD}+Z is the field's own, and leaves the text of the editor`, undoInField.doc === "one one one\n" && undoInField.field === "Find", undoInField);
  await press(page, "Escape");
  await start();
  await press(page, "d", [MOD]);
  const once = await now();
  await press(page, "d", [MOD]);
  const twice = await now();
  check(`${where}: ${MOD}+D selects the word, then its next occurrence, one at a time`, JSON.stringify(once.ranges) === "[[0,3]]" && JSON.stringify(twice.ranges) === "[[0,3],[4,7]]", { once, twice });
  await start();
  await press(page, "ArrowRight");
  const right = await now();
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "x", code: "KeyX", text: "x", windowsVirtualKeyCode: 88 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "x", code: "KeyX", windowsVirtualKeyCode: 88 });
  await sleep(150);
  const typed = await now();
  check(`${where}: an arrow moves the cursor, and a letter is typed`, JSON.stringify(right.ranges) === "[[2,2]]" && typed.doc === "onxe one one\n", { right, typed });
  await page.eval(`(() => { const e = app.workspace.getMostRecentLeaf().view.editor; e.dispatch({ changes: { from: 0, to: e.state.doc.length, insert: "one one one\\n" } }); return true; })()`);
  await start();
  await press(page, "p", [MOD]);
  const palette = await now();
  check(`${where}: a key that the editor does not have goes on to Obsidian (${MOD}+P, the command palette)`, palette.palette, palette);
  await press(page, "Escape");
  await sleep(200);
  // Other keys of one's own, at once in the open editor
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ shortcuts: { replace: ["Mod-h"] } }); return true; })()`);
  await start();
  await press(page, "r", [MOD]);
  const old = await now();
  await press(page, "h", [MOD]);
  const own = await now();
  check(`${where}: replace changed to ${MOD}+H: ${MOD}+R does nothing more, ${MOD}+H opens replace`, !old.bar && own.bar && own.field === "Replace", { old, own });
  await press(page, "Escape");
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ shortcuts: {} }); return true; })()`);
};

// Making a file and renaming one in their dialogs, filled in and sent as a person does with Enter, and what the
// tab says of a file
const files = async (page, where) => {
  await page.eval(`(() => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const dialog = () => document.querySelector(".anpp-name-dialog");
    const file = (path) => app.vault.getAbstractFileByPath(path);
    const tab = () => {
      const { view, tabHeaderInnerTitleEl: name } = app.workspace.getMostRecentLeaf();
      return { type: view.getViewType(), file: view.file?.path ?? null, tab: name.textContent, title: view.titleEl?.textContent ?? null, text: view.editor?.state?.doc.toString() ?? null };
    };
    window.__f = {
      wait, file, tab,
      menu(path) {
        // A menu that keeps what is added to it, and takes whatever else the app asks of one
        const items = {};
        const any = (own) => new Proxy({}, { get: (_, key, self) => own[key] ?? (() => self) });
        const menu = any({ addItem(fill) {
          let title;
          const row = any({ setTitle: (text) => { title = text; return row; }, onClick: (run) => { items[title] = run; return row; } });
          fill(row);
          return menu;
        } });
        app.workspace.trigger("file-menu", menu, file(path), "e2e");
        return items;
      },
      async send(name, extension) {
        const input = dialog().querySelector("input");
        const start = { value: input.value, selected: input.value.slice(input.selectionStart, input.selectionEnd), focused: input === document.activeElement };
        input.value = name;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        if (extension) {
          const select = dialog().querySelector("select");
          select.value = extension;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        dialog().requestSubmit();
        await wait(600);
        return { start, open: !!dialog(), says: document.querySelector(".anpp-refusal")?.textContent ?? null, ...tab() };
      },
      close: () => document.querySelector(".modal-container .modal-bg")?.click(),
    };
    return true;
  })()`);
  const from = `Object.keys(app.commands.commands).find((id) => id === "${ID}:`;
  await page.eval(`app.commands.executeCommandById(${from}create-file"))`);
  const made = await page.eval(`__f.send("made", "py")`);
  check(`${where}: a new file is made in the root of the vault, and opens`, made.start.focused && !made.open && made.type === VIEW && made.file === "made.py" && made.tab === "made.py" && made.title === "made", made);
  const beside = await page.eval(`(async () => { __f.menu("code/a.py")["Create code file here"](); return __f.send("deep/er"); })()`);
  check(`${where}: one made beside another file goes into its folder, with the first extension of the list, and a folder in its name is made`, !beside.open && beside.file === "code/deep/er.ts", beside);
  const again = await page.eval(`(async () => { __f.menu("code")["Create code file here"](); return __f.send("a", "py"); })()`);
  check(`${where}: a name that is there opens that file, and leaves it as it is`, !again.open && again.file === "code/a.py" && again.text === "print('hi')\n", again);
  const empty = await page.eval(`(async () => { __f.menu("code")["Create code file here"](); const sent = await __f.send("  "); const odd = await __f.send("a:b"); __f.close(); await __f.wait(200); return { ...sent, odd: odd.open && odd.says }; })()`);
  check(`${where}: without a name, or with one that Obsidian does not take, nothing is made, and the dialog says why`, empty.open && empty.says === "Type a name first." && /cannot contain/.test(empty.odd), empty);

  await tap(page, "made.py");
  await page.eval(`(() => { __f.menu("made.py")["Rename with extension"](); return true; })()`);
  const refused = await page.eval(`(async () => {
    const out = {};
    for (const name of ["a:b.py", "noextension", "x.zip", "notes.txt"]) out[name] = await __f.send(name);
    return out;
  })()`);
  check(`${where}: renaming starts with the name chosen, without its extension`, refused["a:b.py"].start.value === "made.py" && refused["a:b.py"].start.selected === "made", refused["a:b.py"]);
  check(`${where}: a name that does not do is refused, with the reason`, Object.values(refused).every((r) => r.open && r.file === "made.py") && refused["a:b.py"].says.includes("cannot have :") && refused.noextension.says.includes("needs an extension") && refused["x.zip"].says.endsWith("Open settings") && refused["notes.txt"].says.includes("Another file"), refused);
  const note = await page.eval(`__f.send("Made.md")`);
  check(`${where}: renamed to .md, the file goes on as a note in its tab`, !note.open && note.type === "markdown" && note.file === "Made.md", note);
  const code = await page.eval(`(async () => { __f.menu("Made.md")["Rename with extension"](); return __f.send("made.js"); })()`);
  check(`${where}: and renamed back, as code`, !code.open && code.type === VIEW && code.file === "made.js" && code.tab === "made.js" && code.title === "made", code);
  const gone = await page.eval(`(async () => {
    const leaf = app.workspace.getLeaf("tab");
    await leaf.openFile(__f.file("made.js"));
    await app.vault.delete(__f.file("made.js"));
    await __f.wait(300);
    const left = [];
    app.workspace.iterateAllLeaves((l) => { if (l.tabHeaderInnerTitleEl?.textContent.includes("made")) left.push(l.view.getViewType()); });
    return left;
  })()`);
  check(`${where}: no tab keeps the name of a file that was deleted`, gone.length === 0, gone);
};

// The look of the code, the wheel of the mouse, and the buttons of the find and replace bar
const editing = async (page, where) => {
  await tap(page, "code/b.go");
  const look = await page.eval(`(() => {
    const el = document.body.createDiv(), of = (variable) => { el.style.color = "var(" + variable + ")"; return getComputedStyle(el).color; };
    const spans = [...app.workspace.getMostRecentLeaf().view.contentEl.querySelectorAll(".cm-line span[class]")];
    const colour = (text) => { const span = spans.find((s) => s.textContent === text); return span && getComputedStyle(span).color; };
    const out = { func: colour("func") === of("--code-keyword"), main: colour("main") };
    el.remove();
    return out;
  })()`);
  check(`${where}: code has the colours that Obsidian gives to code`, look.func, look);
  const wheel = await page.eval(`(async () => {
    const plugin = app.plugins.plugins["${ID}"], { contentEl } = app.workspace.getMostRecentLeaf().view;
    const turn = (deltaY, ctrlKey) => { const evt = new WheelEvent("wheel", { deltaY, ctrlKey, bubbles: true, cancelable: true }); contentEl.querySelector(".cm-content").dispatchEvent(evt); return [plugin.settings.fontSize, evt.defaultPrevented]; };
    return [turn(-10, true), turn(10, true), turn(10, false)];
  })()`);
  check(`${where}: Ctrl and the wheel change the size of the font, the wheel alone does not`, wheel[0][0] === wheel[1][0] + 1 && wheel[0][1] && wheel[1][1] && wheel[2][0] === wheel[1][0], wheel);

  await tap(page, "bar.txt");
  await page.eval(`(() => { const { editor } = app.workspace.getMostRecentLeaf().view; editor.focus(); editor.dispatch({ selection: { anchor: 0 } }); return true; })()`);
  await press(page, "f", [MOD]);
  const bar = await page.eval(`(async () => {
    const { contentEl, editor } = app.workspace.getMostRecentLeaf().view;
    const wait = () => new Promise((r) => setTimeout(r, 60));
    const search = () => contentEl.querySelector(".anpp-search");
    const button = (label) => [...search().querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent === label);
    const type = async (field, text) => { const input = search().querySelector("[placeholder='" + field + "']"); input.value = text; input.dispatchEvent(new Event("input", { bubbles: true })); await wait(); };
    const matches = () => contentEl.querySelectorAll(".cm-searchMatch").length;
    const out = { labels: [...search().querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent) };
    await type("Find", "cat");
    out.plain = matches();
    button("Match case").click(); await wait();
    out.cased = [matches(), button("Match case").getAttribute("aria-pressed")];
    button("Match case").click();
    button("Whole word").click(); await wait();
    out.word = matches();
    button("Whole word").click();
    button("Regular expression").click(); await type("Find", "c.t");
    out.regexp = matches();
    button("Regular expression").click(); await type("Find", "cat");
    button("Next match").click(); button("Next match").click();
    out.second = editor.state.selection.main.from;
    button("Previous match").click();
    out.first = editor.state.selection.main.from;
    button("All").click();
    out.all = editor.state.selection.ranges.length;
    await type("Replace", "dog");
    button("Replace all").click(); await wait();
    out.doc = editor.state.doc.toString();
    button("Close search").click(); await wait();
    out.closed = !search() && editor.hasFocus;
    return out;
  })()`);
  check(`${where}: the buttons of the find and replace bar do what they say`, bar.plain === 4 && bar.cased.join() === "2,true" && bar.word === 2 && bar.regexp === 5 && bar.second === 4 && bar.first === 0 && bar.all === 4 && bar.doc === "dog dog dogs dogalog cut\n" && bar.closed, bar);
};

// The page of the keyboard shortcuts in the settings: a key added by pressing it, one taken from another
// command, one removed, and all of them put back
const sameShortcuts = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const shortcutSettings = async (page, where) => {
  await page.eval(`(() => {
    const until = async (what, of) => {
      for (let i = 0; i < 200; i++) {
        const got = of();
        if (got) return got;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error("no " + what);
    };
    const all = (css, el = document) => [...el.querySelectorAll(css)];
    const page = () => all(".setting-page-content").pop();
    const name = (row) => row.querySelector(".setting-item-name")?.textContent;
    const row = (of) => all(".setting-item", page()).find((r) => name(r) === of);
    window.__k = {
      until, all, row,
      shortcuts: () => app.plugins.plugins["${ID}"].settings.shortcuts,
      chips: (of) => all(".setting-hotkey", row(of)).map((c) => c.textContent),
      async open() {
        app.setting.open();
        app.setting.openTabById("${ID}");
        (await until("page of the shortcuts", () => all(".setting-item").find((r) => name(r) === "Keyboard shortcuts"))).click();
        await until("rows of the shortcuts", () => page() && row("Replace"));
        return { headings: all(".setting-group-heading, .setting-item-heading", page()).map((h) => h.textContent).filter(Boolean), rows: all(".setting-item", page()).filter((r) => r.querySelector(".setting-command-hotkeys")).length };
      },
      add(of) { row(of).querySelector(".lucide-plus-circle, .lucide-circle-plus").closest(".clickable-icon").click(); },
      async after(act) {
        const before = app.plugins.plugins["${ID}"].settings;
        await act();
        await until("change", () => app.plugins.plugins["${ID}"].settings !== before);
        await new Promise((r) => setTimeout(r, 100));
        return __k.shortcuts();
      },
    };
    return true;
  })()`);
  const opened = await page.eval(`__k.open()`);
  check(`${where}: the page of the shortcuts shows the 100 commands, in their groups`, opened.rows === 100 && opened.headings.join() === "Code,Terminal,Find and replace,Edit,Lines,Delete,Move the cursor,Select,Undo,Fold,Suggestions", opened);
  const shown = await page.eval(`({ find: __k.chips("Find"), replace: __k.chips("Replace") })`);
  const show = (letter) => (MOD === "Meta" ? "⌘" : "Ctrl+") + letter;
  check(`${where}: find shows ${show("F")} and replace ${show("R")}`, shown.find.join() === show("F") && shown.replace.join() === show("R"), shown);
  await page.eval(`(() => { __k.add("Replace"); return true; })()`);
  const waiting = await page.eval(`__k.chips("Replace")`);
  await press(page, "e", [MOD]);
  await sleep(200);
  const added = await page.eval(`({ shortcuts: __k.shortcuts(), chips: __k.chips("Replace"), open: !!document.querySelector(".modal.mod-settings") })`);
  check(`${where}: a key pressed after the plus is added (${MOD}+E, a hotkey of Obsidian), and the settings stay open`, waiting.includes("Press the keys") && sameShortcuts(added.shortcuts, { replace: ["Mod-r", "Mod-e"] }) && added.chips.join() === [show("R"), show("E")].join() && added.open, { waiting, added });
  await page.eval(`(() => { __k.add("Replace"); return true; })()`);
  await press(page, "Escape");
  await sleep(200);
  const escaped = await page.eval(`({ shortcuts: __k.shortcuts(), chips: __k.chips("Replace"), open: !!document.querySelector(".modal.mod-settings") })`);
  check(`${where}: Escape stops waiting for a key, and leaves the settings open`, JSON.stringify(escaped.shortcuts) === JSON.stringify(added.shortcuts) && escaped.chips.length === 2 && escaped.open, escaped);
  await page.eval(`(() => { __k.add("Replace"); return true; })()`);
  await press(page, "f", [MOD]);
  await sleep(200);
  const taken = await page.eval(`({ shortcuts: __k.shortcuts(), find: __k.chips("Find"), notice: [...document.querySelectorAll(".notice")].map((n) => n.textContent).pop() })`);
  check(`${where}: a key of another command is taken from it, and a notice says so`, sameShortcuts(taken.shortcuts, { replace: ["Mod-r", "Mod-e", "Mod-f"], search: [] }) && taken.find.join() === "No key" && taken.notice?.includes("Find"), taken);
  const removed = await page.eval(`__k.after(() => __k.all(".setting-hotkey", __k.row("Replace"))[1].querySelector(".setting-hotkey-icon").click())`);
  check(`${where}: the x of a key removes it`, sameShortcuts(removed, { replace: ["Mod-r", "Mod-f"], search: [] }), removed);
  await sleep(300);
  const saved = JSON.parse(bytesOf(`.obsidian/plugins/${ID}/data.json`).toString()).shortcuts;
  check(`${where}: the shortcuts are saved, only the changed ones`, sameShortcuts(saved, removed), saved);
  const restored = await page.eval(`(async () => {
    const button = await __k.until("button", () => __k.all(".setting-page-content button").find((b) => b.textContent === "Restore all" && b.isShown()));
    const shortcuts = await __k.after(() => button.click());
    const out = { shortcuts, find: __k.chips("Find"), replace: __k.chips("Replace"), gone: !__k.all(".setting-page-content button").some((b) => b.textContent === "Restore all" && b.isShown()) };
    app.setting.close();
    return out;
  })()`);
  check(`${where}: Restore all puts back every original key, and the button goes`, JSON.stringify(restored.shortcuts) === "{}" && restored.find.join() === show("F") && restored.replace.join() === show("R") && restored.gone, restored);
};

let page;
try {
  page = await app.connect();
  await app.minimize(page);
  const on = await ready(page);
  log("Obsidian", await page.eval(`navigator.userAgent.match(/obsidian\\/[\\d.]+/)?.[0]`));
  check("the plugin runs", on.plugins.includes(ID), on);

  await scenario(page, "desktop");
  await tap(page, "code/a.py");
  check("desktop: no toolbar for the keyboard of a phone", (await page.eval(`app.workspace.getMostRecentLeaf().view.contentEl.querySelector(".anpp-toolbar") === null`)), "a toolbar");
  await keys(page, "desktop");
  await editing(page, "desktop");
  await files(page, "desktop");
  await shortcutSettings(page, "desktop");

  // A theme is made when one is first chosen, and comes to the open editors and to the ones opened after
  const themed = await page.eval(`(async () => {
    const plugin = app.plugins.plugins["${ID}"];
    const colour = (variable) => { const el = document.body.createDiv(); el.style.color = "var(" + variable + ")"; const { color } = getComputedStyle(el); el.remove(); return color; };
    const look = () => {
      const cm = app.workspace.getMostRecentLeaf().view.contentEl.querySelector(".cm-editor");
      return { bg: getComputedStyle(cm).backgroundColor, obsidian: getComputedStyle(cm.querySelector(".cm-gutters")).color === colour("--text-faint") };
    };
    const before = look();
    plugin.changeSettings({ theme: "dracula" });
    await new Promise((r) => setTimeout(r, 100));
    const set = look();
    const leaf = app.workspace.getLeaf("tab");
    await leaf.openFile(app.vault.getAbstractFileByPath("notes.txt"));
    const opened = look();
    plugin.changeSettings({ theme: "" });
    const back = look();
    leaf.detach();
    return { before, set, opened, back };
  })()`);
  check("desktop: a theme chosen comes to the open editor and to one opened after, and goes again", themed.before.obsidian && !themed.set.obsidian && themed.set.bg === "rgb(40, 42, 54)" && themed.opened.bg === "rgb(40, 42, 54)" && themed.back.obsidian && themed.back.bg === themed.before.bg, themed);

  // A change is saved
  await tap(page, "notes.txt");
  await page.eval(`(async () => {
    const view = app.workspace.getMostRecentLeaf().view;
    view.editor.dispatch({ changes: { from: 0, insert: "edited " } });
    await view.save();
    return true;
  })()`);
  await sleep(500);
  check("desktop: a change to a text file is saved", bytesOf("notes.txt").toString("utf8") === "edited plain text\n", bytesOf("notes.txt").toString("utf8"));

  // A binary file that changes outside while it is open is not written over when the tab closes
  await tap(page, "blob.dat");
  const NEXT = [0x00, 0x07, 0x00, 0x08];
  await page.eval(`(async () => { await app.vault.modifyBinary(app.vault.getFileByPath("blob.dat"), new Uint8Array(${JSON.stringify(NEXT)}).buffer); await new Promise((r) => setTimeout(r, 500)); app.workspace.getMostRecentLeaf()?.detach(); await new Promise((r) => setTimeout(r, 300)); return true; })()`);
  await sleep(2500);
  check("desktop: a binary file that changed while it was open keeps the change", bytesOf("blob.dat").equals(Buffer.from(NEXT)), [...bytesOf("blob.dat")]);

  // The settings
  await toolbarSettings(page, "desktop", false);
  // Settings that sync or another program writes into the settings file come to the open editors
  await tap(page, "code/a.py");
  const file = `.obsidian/plugins/${ID}/data.json`;
  const settings = JSON.parse(bytesOf(file).toString());
  await sleep(1100);
  write(file, JSON.stringify({ ...settings, fontSize: 21 }));
  const synced = await page.eval(`(async () => {
    const font = () => getComputedStyle(app.workspace.getMostRecentLeaf().view.contentEl.querySelector(".cm-content")).fontSize;
    for (let i = 0; i < 100 && font() !== "21px"; i++) await new Promise((r) => setTimeout(r, 50));
    const out = { font: font(), size: app.plugins.plugins["${ID}"].settings.fontSize };
    await app.plugins.plugins["${ID}"].changeSettings({ fontSize: ${settings.fontSize} });
    return out;
  })()`);
  check("desktop: settings written by another program come to the open editors", synced.font === "21px" && synced.size === 21, synced);

  // The setting off: such files go to another app again
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ openOthers: false }); return true; })()`);
  const off = await tap(page, "data.weird");
  check("desktop: with the setting off, a file of an unknown extension goes to another app", off.handed.includes("data.weird"), off);
  const offPy = await tap(page, "code/a.py");
  check("desktop: with the setting off, the extensions of the list still open here", offPy.type === VIEW && offPy.handed.length === 0, offPy);
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ openOthers: true }); return true; })()`);

  // A plugin that registers an extension later gets it
  const later = await page.eval(`(async () => {
    let error = null;
    try { app.viewRegistry.registerExtensions(["weird"], "markdown"); } catch (e) { error = String(e); }
    return { error, type: app.viewRegistry.getTypeByExtension("weird") };
  })()`);
  const laterTap = await tap(page, "data.weird");
  check("desktop: a plugin that registers an extension later can, and its view opens the file", later.error === null && later.type === "markdown" && laterTap.type === "markdown", { later, laterTap });
  await page.eval(`(() => { app.viewRegistry.unregisterExtensions(["weird"]); return true; })()`);

  // Turned off, the plugin leaves the registry as it was
  const offPlugin = await page.eval(`(async () => {
    await app.plugins.disablePlugin("${ID}");
    const r = app.viewRegistry;
    const own = Object.getPrototypeOf(r).getTypeByExtension;
    const out = { txt: r.getTypeByExtension("txt") ?? null, same: r.getTypeByExtension === own };
    await app.plugins.enablePlugin("${ID}");
    await new Promise((r) => setTimeout(r, 500));
    out.again = r.getTypeByExtension("txt") ?? null;
    return out;
  })()`);
  check("desktop: turned off, the plugin opens nothing more, and on again it does", offPlugin.txt === null && offPlugin.same && offPlugin.again === VIEW, offPlugin);

  // An extension of the list that another view has already: the plugin leaves it, and takes the others, one by one
  // then. Else all in one go: the file explorer is updated once, and not once for each extension. (The notice that
  // tells of it is not looked for: a minimized window draws no frame, and Obsidian puts notices in with one.)
  const taken = await page.eval(`(async () => {
    const r = app.viewRegistry;
    let updates = 0;
    const ref = r.on("extensions-updated", () => updates++);
    await app.plugins.disablePlugin("${ID}");
    r.registerExtensions(["lua"], "markdown");
    updates = 0;
    await app.plugins.enablePlugin("${ID}");
    await new Promise((r) => setTimeout(r, 300));
    const out = { lua: r.getTypeByExtension("lua"), py: r.isExtensionRegistered("py"), taken: updates, registered: Object.values(r.typeByExtension).filter((type) => type === "${VIEW}").length };
    await app.plugins.disablePlugin("${ID}");
    r.unregisterExtensions(["lua"]);
    updates = 0;
    await app.plugins.enablePlugin("${ID}");
    out.updates = updates;
    out.luaAfter = r.getTypeByExtension("lua");
    r.offref(ref);
    return out;
  })()`);
  check("desktop: an extension that another view has is left to it, and the others are taken", taken.lua === "markdown" && taken.py && taken.registered === 18 && taken.taken === 18 && taken.luaAfter === VIEW, taken);
  check("desktop: turned on, the plugin updates the file explorer once for all its extensions", taken.updates === 1, taken);
  check("desktop: no error on the page", (await page.eval(`window.__errors.length`)) === 0, await page.eval(`window.__errors`));

  // The same inside the mobile emulation of the app
  await page.eval(`(() => { setTimeout(() => app.emulateMobile(true), 100); return true; })()`);
  await sleep(4000);
  page.close();
  page = await app.connect();
  await app.minimize(page, true);
  const mobile = await ready(page);
  check("mobile: the app runs as on a phone, with the plugin", mobile.mobile && mobile.plugins.includes(ID), mobile);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 800, height: 1280, deviceScaleFactor: 1, mobile: true });
  const traces = await page.eval(`(async () => {
    app.setting.open();
    app.setting.openTabById("${ID}");
    await new Promise((r) => setTimeout(r, 500));
    const name = (row) => row.querySelector(".setting-item-name")?.textContent;
    const text = document.querySelector(".modal.mod-settings")?.textContent ?? "";
    [...document.querySelectorAll(".setting-item")].find((row) => name(row) === "Keyboard shortcuts").click();
    await new Promise((r) => setTimeout(r, 500));
    const page = [...document.querySelectorAll(".setting-page-content")].pop();
    const out = {
      settings: text.includes("Editor") && !/terminal|Shell on/i.test(text.replace(/Keyboard shortcuts.*?Hotkeys\\./, "")),
      shortcuts: page.querySelectorAll(".setting-command-hotkeys").length,
      page: /terminal/i.test(page.textContent),
      commands: Object.keys(app.commands.commands).filter((id) => id.startsWith("${ID}:")),
    };
    app.setting.close();
    return out;
  })()`);
  check("mobile: nothing of the terminal is there: no settings, no shortcuts, no commands", traces.settings && traces.shortcuts === 98 && !traces.page && !traces.commands.some((id) => /terminal|run-file/.test(id)), traces);
  await scenario(page, "mobile");
  await page.screenshot(join(work, "mobile.png"));
  await tap(page, "Dockerfile");
  await page.screenshot(join(work, "mobile-dockerfile.png"));
  await tap(page, "blob.dat");
  await page.screenshot(join(work, "mobile-not-text.png"));
  // A keyboard on a tablet
  await keys(page, "mobile");

  // The toolbar above the keyboard, tapped with a finger
  // The window is not in front: without this the page has no focus to give the editor.
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await tap(page, "tool.py");
  const editor = `app.workspace.getMostRecentLeaf().view`;
  const state = () => page.eval(`(() => {
    const view = ${editor}, bar = view.contentEl.querySelector(".anpp-toolbar");
    const shown = !!bar && getComputedStyle(bar).display !== "none";
    return { made: !!bar, doc: view.editor.state.doc.toString(), at: view.editor.state.selection.main.head, focused: view.editor.hasFocus, shown,
      barBottom: shown ? Math.round(bar.getBoundingClientRect().bottom) : null, viewBottom: Math.round(view.contentEl.getBoundingClientRect().bottom),
      editorBottom: Math.round(view.contentEl.querySelector(".cm-editor").getBoundingClientRect().bottom), barTop: shown ? Math.round(bar.getBoundingClientRect().top) : null };
  })()`);
  const locate = (name) => page.eval(`(() => {
      const el = [...${editor}.contentEl.querySelectorAll(".anpp-toolbar-key")].find((k) => k.getAttribute("aria-label") === ${JSON.stringify(name)});
      el.scrollIntoView({ inline: "center", block: "nearest" });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
  const key = async (name, hold = 60) => {
    await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [await locate(name)] });
    await sleep(hold);
    await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(200);
    return state();
  };
  await page.eval(`(() => { const e = ${editor}.editor; e.focus(); e.dispatch({ selection: { anchor: 1 } }); return true; })()`);
  // The emulation runs as the app for iOS on a Mac, where the focus alone brings up the toolbar, and else as the one for Android
  const noKeyboard = await state();
  if (process.platform === "darwin") check("mobile: as on iOS, the focus brings up the toolbar", noKeyboard.focused && noKeyboard.shown, noKeyboard);
  else check("mobile: no toolbar while the keyboard of the screen is down, and none made yet", noKeyboard.focused && noKeyboard.shown === false && noKeyboard.made === false, noKeyboard);
  // What the app for Android sends when its keyboard comes up
  await page.eval(`(() => { window.dispatchEvent(new Event("keyboardWillShow")); return true; })()`);
  await sleep(300);
  const typing = await state();
  await page.screenshot(join(work, "mobile-toolbar.png"));
  check("mobile: with the focus in the editor, the toolbar is at the bottom of the view, below the editor", typing.shown && Math.abs(typing.barBottom - typing.viewBottom) <= 1 && typing.editorBottom <= typing.barTop + 1, typing);
  const brace = await key("{");
  check("mobile: a bracket of the toolbar comes with its closing one, and the focus stays in the editor", brace.doc === "x{}\n" && brace.at === 2 && brace.focused, brace);
  const indent = await key("Indent");
  check("mobile: Indent puts in the spaces of the tab size", indent.doc === "x{    }\n" && indent.at === 6 && indent.focused, indent);
  const left = await key("Left");
  check("mobile: Left moves the cursor", left.at === 5 && left.focused, left);
  const undone = await key("Undo");
  const redone = await key("Redo");
  check("mobile: Undo takes back, and Redo puts it again", undone.doc !== "x{    }\n" && redone.doc === "x{    }\n" && redone.focused, { undone, redone });
  const comment = await key("Toggle comment");
  check("mobile: Toggle comment comments the line out, in the language of the file", comment.doc.startsWith("# x{") && comment.focused, comment);
  await page.eval(`(() => { const e = ${editor}.editor; e.dispatch({ selection: { anchor: e.state.doc.line(1).to } }); return true; })()`);
  const end = (await state()).at;
  const held = await key("Left", 900);
  check("mobile: held, Left goes on moving", end - held.at >= 3 && held.focused, { end, held });
  // Held while the toolbar goes from under the finger (the keyboard goes down), a key stops
  await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [await locate("Right")] });
  await sleep(700);
  await page.eval(`(() => { ${editor}.editor.contentDOM.blur(); return true; })()`);
  await sleep(200);
  const gone1 = await state();
  await sleep(500);
  const gone2 = await state();
  await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  check("mobile: a key held while the toolbar goes stops", !gone1.shown && gone1.at === gone2.at, { gone1, gone2 });
  await page.eval(`(() => { ${editor}.editor.focus(); return true; })()`);
  await sleep(200);
  const quote = await key('"');
  check("mobile: a symbol of the toolbar is typed", quote.doc.includes('"') && quote.focused, quote);
  await page.eval(`(() => { window.__original = app.plugins.plugins["${ID}"].settings.toolbarKeys; return true; })()`);
  // Other keys, while the toolbar shows: the row is made anew at once, and the focus stays
  const row = () => page.eval(`[...${editor}.contentEl.querySelectorAll(".anpp-toolbar-key")].map((k) => k.getAttribute("aria-label"))`);
  const LONG = "console.log(value);";
  await page.eval(`(async () => { const e = ${editor}.editor; e.dispatch({ changes: { from: 0, to: e.state.doc.length, insert: "one two\\n" }, selection: { anchor: 0 } }); await app.plugins.plugins["${ID}"].changeSettings({ toolbarKeys: [{ text: "=> " }, { action: "word-right" }, { action: "a later one" }, { action: "duplicate-line" }, { text: ${JSON.stringify(LONG)} }] }); return true; })()`);
  const others = { row: await row(), state: await state(), bars: await page.eval(`${editor}.contentEl.querySelectorAll(".anpp-toolbar").length`) };
  check("mobile: the toolbar takes over other keys at once, without the one it does not know, and keeps the one that hides the keyboard", others.row.join("|") === ["=> ", "Word right", "Duplicate line", LONG, "Hide keyboard"].join("|") && others.state.shown && others.state.focused && others.bars === 1, others);
  const width = await page.eval(`(() => { const k = [...${editor}.contentEl.querySelectorAll(".anpp-toolbar-key")][3]; return { key: Math.round(k.getBoundingClientRect().width), whole: k.firstChild.scrollWidth, shown: k.firstChild.clientWidth }; })()`);
  check("mobile: a long text is cut short on its key", width.key < 160 && width.whole > width.shown, width);
  await page.screenshot(join(work, "mobile-toolbar-own.png"));
  const arrow = await key("=> ");
  const word = await key("Word right");
  const line = await key("Duplicate line");
  check("mobile: a key of one's own types its text, and the added actions run", arrow.doc === "=> one two\n" && word.at === 6 && line.doc === "=> one two\n=> one two\n" && line.focused, { arrow, word, line });
  // What each of the actions that can be added does: the text stays, if no other is given
  const CODE = "if x:\n    one two\n    one\n";
  const MOVED = "    one two\nif x:\n    one\n";
  const ACTIONS = [
    ["word-left", "Word left", [17, 17], [[14, 14]]],
    ["line-start", "Start of line", [17, 17], [[6, 6]]],
    ["line-end", "End of line", [10, 10], [[17, 17]]],
    ["file-start", "Start of file", [17, 17], [[0, 0]]],
    ["file-end", "End of file", [0, 0], [[26, 26]]],
    ["select-line", "Select line", [10, 10], [[6, 18]]],
    ["select-all", "Select all", [10, 10], [[0, 26]]],
    ["select-next", "Select next occurrence", [10, 13], [[10, 13], [22, 25]]],
    ["delete-line", "Delete line", [10, 10], null, "if x:\n    one\n"],
    ["move-line-up", "Move line up", [10, 10], [[4, 4]], MOVED],
    ["move-line-down", "Move line down", [0, 0], [[12, 12]], MOVED],
    ["fold", "Fold", [0, 0], [[0, 0]], CODE, 1],
    ["unfold", "Unfold", [0, 0], [[0, 0]], CODE, 0],
  ];
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ toolbarKeys: ${JSON.stringify(ACTIONS.map(([action]) => ({ action })))} }); return true; })()`);
  const wrong = [];
  for (const [action, name, [anchor, head], ranges, doc = CODE, folds] of ACTIONS) {
    if (action !== "unfold") await page.eval(`(() => { const e = ${editor}.editor; e.dispatch({ changes: { from: 0, to: e.state.doc.length, insert: ${JSON.stringify(CODE)} } }); e.dispatch({ selection: { anchor: ${anchor}, head: ${head} } }); return true; })()`);
    await key(name);
    const got = await page.eval(`(() => { const { contentEl, editor: e } = ${editor}; return { doc: e.state.doc.toString(), ranges: e.state.selection.ranges.map((r) => [r.from, r.to]), folds: contentEl.querySelectorAll(".cm-foldPlaceholder").length, focused: e.hasFocus }; })()`);
    if (got.doc !== doc || !got.focused || (ranges && JSON.stringify(got.ranges) !== JSON.stringify(ranges)) || (folds !== undefined && got.folds !== folds)) wrong.push({ action, ...got });
  }
  check(`mobile: the ${ACTIONS.length} other actions that can be added do what they say`, wrong.length === 0, wrong);
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ toolbarKeys: [] }); return true; })()`);
  const bare = { row: await row(), state: await state() };
  check("mobile: without any key, the one that hides the keyboard stays", bare.row.join() === "Hide keyboard" && bare.state.shown && bare.state.focused, bare);
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ toolbarKeys: window.__original }); return true; })()`);
  const typedIn = (await state()).doc;
  await page.eval(`(async () => { await ${editor}.save(); return true; })()`);
  await sleep(300);
  check("mobile: what the toolbar typed is saved", bytesOf("tool.py").toString("utf8") === typedIn, bytesOf("tool.py").toString("utf8"));
  const hidden = await key("Hide keyboard");
  check("mobile: Hide keyboard takes the focus from the editor, and the toolbar goes", !hidden.focused && hidden.shown === false, hidden);
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ mobileToolbar: false }); ${editor}.editor.focus(); window.dispatchEvent(new Event("keyboardWillShow")); return true; })()`);
  await sleep(300);
  const noBar = await state();
  check("mobile: with its setting off, no toolbar", noBar.focused && noBar.shown === false, noBar);
  await page.eval(`(async () => { await app.plugins.plugins["${ID}"].changeSettings({ mobileToolbar: true }); return true; })()`);
  await toolbarSettings(page, "mobile", true);
  check("mobile: no error on the page", (await page.eval(`window.__errors.length`)) === 0, await page.eval(`window.__errors`));
} catch (error) {
  failures.push(String(error));
  log("ERROR", error);
} finally {
  page?.close();
  if (process.env.KEEP) {
    log("left running on port", app.port);
  } else {
    app.stop();
  }
}
log(failures.length === 0 ? "ALL OK" : `FAILED: ${failures.join("; ")}`);
process.exit(failures.length === 0 ? 0 : 1);
