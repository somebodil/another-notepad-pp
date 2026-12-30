// Runs the plugin inside a real Obsidian (desktop, then its mobile emulation) under hard cases: large files,
// a long line, many tabs, quick switching, files that change, go or get another name while open, line
// breaks and byte order marks, odd names. Says how long things took, and checks that no file lost a byte.
// usage: node e2e/stress.mjs <work dir> <folder with main.js, manifest.json, styles.css> <Obsidian program> <label> [cdp port]
import { randomBytes } from "node:crypto";
import { ID, VIEW, emulateMobile, openObsidian, ready, sleep, tap, testVault, version } from "./obsidian.mjs";

const [work, pluginDir, obsidian, label, port] = process.argv.slice(2);
const t = testVault(work, label);
const { write, bytesOf, check, log } = t;

// Files of the test
const BIG_LINES = 400000;
const big = Array.from({ length: BIG_LINES }, (_, i) => `${String(i).padStart(6, "0")} INFO worker-${i % 17} handled request ${i * 7919 % 100003} in ${i % 997} ms\n`).join("");
write("big.log", big);
const long = JSON.stringify(Array.from({ length: 400000 }, (_, i) => (i % 3 === 0 ? `item-${i}` : i)));
write("long.json", long);
const HUGE = randomBytes(30 * 1024 * 1024);
write("huge.dat", HUGE);
const lateBad = Buffer.concat([Buffer.from("a".repeat(1024 * 1024)), Buffer.from([0xff]), Buffer.from("tail\n")]);
write("late-bad.txt", lateBad);
const lateNul = `${"a".repeat(20000)}\0b\n`;
write("late-nul.txt", lateNul);
write("crlf.bat", "echo a\r\necho b\r\n");
write("cr.txt", "a\rb\r");
write("mixed.txt", "a\r\nb\r\nc\n");
write("bom.csv", "﻿a,b\n1,2\n");
write("empty.txt", "");
write("unicode.txt", "한글 줄\n😀 emoji, é combining\n");
const ODD = ["x.constructor", "y.__proto__", "z.toString", "UPPER.TXT", "名前.テキスト", "dots.in.name.cfg", "noext"];
for (const name of ODD) write(`odd/${name}`, `${name}\n`);
write("odd/a.tar.gz", Buffer.from([0x1f, 0x8b, 0x08, 0x00]));
for (let i = 0; i < 60; i++) write(`many/f${String(i).padStart(2, "0")}.txt`, `file ${i}\nsecond line\n`);
for (let i = 0; i < 10; i++) {
  write(`rapid/r${i}.txt`, `text ${i}\n`);
  write(`rapid/b${i}.dat`, Buffer.from([0, i, 0, 255]));
}
// A vault of some size: the plugin should not care
for (let i = 0; i < 5000; i++) write(`bulk/${Math.floor(i / 100)}/n${i}.md`, `# ${i}\n`);
const snapshot = () => Object.fromEntries([...ODD.map((n) => `odd/${n}`), "odd/a.tar.gz", "huge.dat", "late-bad.txt", ...Array.from({ length: 10 }, (_, i) => [`rapid/r${i}.txt`, `rapid/b${i}.dat`]).flat()].map((f) => [f, bytesOf(f)]));

const app = openObsidian(t, { work, pluginDir, obsidian, port: Number(port ?? 9352) });

// Helpers inside the page
const HELPERS = `(() => {
  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.__t = {
    file: (path) => app.vault.getAbstractFileByPath(path),
    // Opens a file in the tab given (or a new one), and says how long it took to load and to be drawn
    async open(path, leaf) {
      const file = this.file(path);
      if (!file) throw new Error("no file " + path);
      leaf = leaf ?? app.workspace.getLeaf("tab");
      const t0 = performance.now();
      await leaf.openFile(file, { active: true });
      // A tab in the background may wait to be loaded until it is shown (on a phone)
      await leaf.loadIfDeferred?.();
      const loaded = performance.now() - t0;
      await frames();
      return { loaded: Math.round(loaded), drawn: Math.round(performance.now() - t0), leaf };
    },
    // A new tab with the file in it, loaded
    async tab(path) {
      return (await this.open(path)).leaf;
    },
    view: () => app.workspace.getMostRecentLeaf()?.view,
    state(view) {
      view = view ?? this.view();
      const box = view?.contentEl?.querySelector(".anpp-not-text");
      return { type: view?.getViewType(), file: view?.file?.path ?? null, notText: !!box, doc: view?.editor?.state?.doc.length ?? null };
    },
    // Closes every tab of the code editor but keeps the last one, empty, as closing tabs by hand does:
    // Obsidian needs a tab to open new ones next to
    async closeAll() {
      const leaves = app.workspace.getLeavesOfType("${VIEW}");
      const last = leaves.pop();
      for (const leaf of leaves) leaf.detach();
      await last?.setViewState({ type: "empty" });
    },
  };
  return true;
})()`;

const scenario = async (page, where) => {
  await page.eval(HELPERS);
  const before = snapshot();

  // Large files
  const bigOpen = await page.eval(`(async () => { const r = await __t.open("big.log"); return { ...r, leaf: undefined, ...__t.state() }; })()`);
  log(`${where}: big.log, ${(big.length / 1e6).toFixed(1)} MB in ${BIG_LINES} lines: loaded in ${bigOpen.loaded} ms, drawn in ${bigOpen.drawn} ms`);
  check(`${where}: a file of 20 MB opens whole`, bigOpen.type === VIEW && bigOpen.doc === big.length, bigOpen);
  const bigSave = await page.eval(`(async () => {
    const view = __t.view();
    view.editor.dispatch({ changes: { from: view.editor.state.doc.length, insert: "END\\n" } });
    const t0 = performance.now();
    await view.save();
    return Math.round(performance.now() - t0);
  })()`);
  await sleep(300);
  log(`${where}: big.log saved after a change at its end in ${bigSave} ms`);
  check(`${where}: the large file holds the change and nothing else changed`, bytesOf("big.log").equals(Buffer.from(big + "END\n")), bytesOf("big.log").length);
  write("big.log", big);
  await sleep(1500);

  const longOpen = await page.eval(`(async () => { const r = await __t.open("long.json"); const view = __t.view(); view.editor.dispatch({ changes: { from: 1, insert: "\\"first\\"," } }); const t0 = performance.now(); await view.save(); return { ...r, leaf: undefined, save: Math.round(performance.now() - t0), ...__t.state() }; })()`);
  await sleep(300);
  log(`${where}: long.json, one line of ${(long.length / 1e6).toFixed(1)} MB: loaded in ${longOpen.loaded} ms, drawn in ${longOpen.drawn} ms, saved in ${longOpen.save} ms`);
  check(`${where}: a line of 5 MB opens, and a change in it is saved`, longOpen.type === VIEW && bytesOf("long.json").toString() === `["first",${long.slice(1)}`, longOpen);
  write("long.json", long);

  const hugeOpen = await page.eval(`(async () => { const r = await __t.open("huge.dat"); return { ...r, leaf: undefined, ...__t.state() }; })()`);
  log(`${where}: huge.dat, 30 MB of random bytes: told not text in ${hugeOpen.loaded} ms`);
  check(`${where}: 30 MB of random bytes are not shown`, hugeOpen.notText && hugeOpen.doc === 0, hugeOpen);
  const lateBadOpen = await page.eval(`(async () => { await __t.open("late-bad.txt"); return __t.state(); })()`);
  check(`${where}: a byte that is not UTF-8 after 1 MB of text makes the file not text`, lateBadOpen.notText, lateBadOpen);
  await page.eval(`(async () => { await __t.closeAll(); return true; })()`);

  // Files only opened and closed keep their bytes
  const untouched = ["crlf.bat", "cr.txt", "mixed.txt", "bom.csv", "late-nul.txt", "unicode.txt"];
  const kept = Object.fromEntries(untouched.map((f) => [f, bytesOf(f)]));
  await page.eval(`(async () => { for (const f of ${JSON.stringify(untouched)}) await __t.open(f); await __t.closeAll(); return true; })()`);
  await sleep(2500);
  const touched = untouched.filter((f) => !bytesOf(f).equals(kept[f]));
  check(`${where}: files only opened and closed keep every byte, line breaks and byte order marks too`, touched.length === 0, touched);

  // Text that goes back as it came
  const roundTrip = async (path, insert, expected) => {
    const r = await page.eval(`(async () => {
      await __t.open(${JSON.stringify(path)});
      const view = __t.view();
      if (__t.state(view).notText) return { notText: true };
      view.editor.dispatch({ changes: { from: 0, insert: ${JSON.stringify(insert)} } });
      await view.save();
      return { shown: view.editor.state.doc.toString().slice(0, 40) };
    })()`);
    await sleep(300);
    const got = bytesOf(path);
    check(`${where}: ${path} keeps its bytes besides the change`, got.equals(Buffer.from(expected)), { r, got: JSON.stringify(got.toString()) });
  };
  await roundTrip("late-nul.txt", "X", `X${lateNul}`);
  await roundTrip("crlf.bat", "rem\r\n", "rem\r\necho a\r\necho b\r\n");
  await roundTrip("cr.txt", "X", "Xa\rb\r");
  await roundTrip("mixed.txt", "X", "Xa\r\nb\r\nc\r\n");
  await roundTrip("bom.csv", "x,", "﻿x,a,b\n1,2\n");
  await roundTrip("empty.txt", "hello", "hello");
  await roundTrip("unicode.txt", "앞 ", "앞 한글 줄\n😀 emoji, é combining\n");
  const bomShown = await page.eval(`(async () => { await __t.open("bom.csv"); return __t.view().editor.state.doc.toString().charCodeAt(0); })()`);
  check(`${where}: the byte order mark is not shown as a character`, bomShown !== 0xfeff, bomShown);
  await page.eval(`(async () => { await __t.closeAll(); return true; })()`);
  write("crlf.bat", "echo a\r\necho b\r\n");
  write("cr.txt", "a\rb\r");
  write("mixed.txt", "a\r\nb\r\nc\n");
  write("bom.csv", "﻿a,b\n1,2\n");
  write("empty.txt", "");
  write("unicode.txt", "한글 줄\n😀 emoji, é combining\n");
  write("late-nul.txt", lateNul);
  await sleep(1500);

  // Odd names
  for (const name of ODD) {
    const r = await tap(page, `odd/${name}`);
    check(`${where}: odd/${name} opens in the code editor`, r.type === VIEW && r.file === `odd/${name}` && r.text?.includes(name) && r.handed.length === 0, r);
  }
  const gz = await tap(page, "odd/a.tar.gz");
  check(`${where}: a.tar.gz goes to another app`, gz.handed.includes("odd/a.tar.gz"), gz);

  // Many tabs
  const many = await page.eval(`(async () => {
    await __t.closeAll();
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) await __t.open("many/f" + String(i).padStart(2, "0") + ".txt");
    const ms = Math.round(performance.now() - t0);
    const leaves = app.workspace.getLeavesOfType("${VIEW}");
    for (const leaf of leaves) await leaf.loadIfDeferred?.();
    const right = leaves.filter((l) => l.view.editor?.state.doc.toString().startsWith("file ")).length;
    const t1 = performance.now();
    await __t.closeAll();
    return { ms, count: leaves.length, right, closed: Math.round(performance.now() - t1), left: app.workspace.getLeavesOfType("${VIEW}").length };
  })()`);
  log(`${where}: 60 tabs opened in ${many.ms} ms (${Math.round(many.ms / 60)} ms each), closed in ${many.closed} ms`);
  check(`${where}: 60 tabs open, each with its file, and all close`, many.count === 60 && many.right === 60 && many.left === 0, many);

  // Quick switching in one tab, between text and binary files, without waiting. Obsidian drops a file
  // that comes while the tab still opens the one before, so the tab ends with one of the last few.
  const rapid = await page.eval(`(async () => {
    const leaf = app.workspace.getLeaf("tab");
    const order = [];
    for (let round = 0; round < 3; round++) for (let i = 0; i < 10; i++) order.push("rapid/r" + i + ".txt", "rapid/b" + i + ".dat");
    order.push("rapid/r3.txt");
    const loads = [];
    for (const path of order) { loads.push(leaf.openFile(__t.file(path)).catch((e) => String(e))); await new Promise((r) => setTimeout(r, 2)); }
    const errors = (await Promise.all(loads)).filter(Boolean);
    await new Promise((r) => setTimeout(r, 800));
    const view = leaf.view;
    const out = { errors, ...__t.state(view), text: view.notText ? null : view.editor?.state.doc.toString() };
    // A change now goes to the file that is shown, if it is text
    view.editor.dispatch({ changes: { from: 0, insert: "!" } });
    await view.save();
    leaf.detach();
    return out;
  })()`);
  await sleep(2500);
  const texts = Array.from({ length: 10 }, (_, i) => [`rapid/r${i}.txt`, `text ${i}\n`]);
  const shownText = texts.find(([f]) => f === rapid.file);
  const asItIs = shownText ? !rapid.notText && rapid.text === shownText[1] : /^rapid\/b\d\.dat$/.test(rapid.file ?? "") && rapid.notText;
  check(`${where}: after 61 quick switches the tab shows the last file it took (${rapid.file}), as it is`, asItIs && rapid.errors.length === 0, rapid);
  const written = texts.filter(([f, text]) => bytesOf(f).toString() !== text).map(([f]) => [f, bytesOf(f).toString()]);
  check(`${where}: and a change goes into that file only`, shownText ? written.length === 1 && written[0][0] === shownText[0] && written[0][1] === `!${shownText[1]}` : written.length === 0, written);
  for (const [f, text] of texts) write(f, text);
  await sleep(1200);

  // A change, then at once another file in the same tab: the change is saved, the other file is not touched
  const switched = await page.eval(`(async () => {
    const leaf = await __t.tab("rapid/r5.txt");
    leaf.view.editor.dispatch({ changes: { from: 0, insert: "typed " } });
    await leaf.openFile(__t.file("rapid/b5.dat"));
    await leaf.openFile(__t.file("rapid/r6.txt"));
    const state = __t.state(leaf.view);
    leaf.detach();
    return state;
  })()`);
  await sleep(2500);
  check(`${where}: a change made just before switching is saved into its file`, bytesOf("rapid/r5.txt").toString() === "typed text 5\n" && switched.file === "rapid/r6.txt", { switched, r5: bytesOf("rapid/r5.txt").toString() });
  write("rapid/r5.txt", "text 5\n");
  await sleep(1200);

  // After a file that is not text, a tab closed while the next one is still read
  const unread = ["rapid/r7.txt", "rapid/b7.dat", "rapid/r8.txt"], had = unread.map(bytesOf);
  await page.eval(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const leaf = await __t.tab("rapid/r7.txt");
    await leaf.openFile(__t.file("rapid/b7.dat"));
    const { vault } = app, own = vault.readBinary;
    vault.readBinary = async (file) => { await wait(500); return own.call(vault, file); };
    try {
      const opening = leaf.openFile(__t.file("rapid/r8.txt"));
      await wait(100);
      leaf.detach();
      await opening;
      await wait(600);
    } finally {
      delete vault.readBinary;
    }
    return true;
  })()`);
  await sleep(500);
  const lost = unread.filter((f, i) => !bytesOf(f).equals(had[i]));
  check(`${where}: a file still read when its tab closes keeps every byte`, lost.length === 0, lost.map((f) => [f, bytesOf(f).length]));

  // Changes from outside while a file is open
  const outside = await page.eval(`(async () => {
    const file = __t.file("many/f10.txt");
    const leaf = await __t.tab("many/f10.txt");
    const view = leaf.view;
    // The cursor after "second"
    view.editor.dispatch({ selection: { anchor: view.editor.state.doc.toString().indexOf("second") + 6 } });
    await app.vault.modify(file, "a new first line\\nfile 10\\nsecond line\\n");
    await new Promise((r) => setTimeout(r, 300));
    const doc = view.editor.state.doc.toString();
    const head = view.editor.state.selection.main.head;
    const cursorAfter = doc.slice(head - 6, head);
    // Typed, and the file changes outside before the save
    view.editor.dispatch({ changes: { from: view.editor.state.doc.length, insert: "typed here\\n" } });
    await app.vault.modify(file, "a new first line\\nfile 10\\nsecond line\\nfrom outside\\n");
    await new Promise((r) => setTimeout(r, 300));
    await view.save();
    const merged = view.editor.state.doc.toString();
    leaf.detach();
    return { doc, cursorAfter, merged };
  })()`);
  await sleep(500);
  check(`${where}: a change from outside shows, and the cursor stays by its text`, outside.doc === "a new first line\nfile 10\nsecond line\n" && outside.cursorAfter === "second", outside);
  const f10 = bytesOf("many/f10.txt").toString();
  check(`${where}: a change from outside before a save keeps what was typed and what came`, f10.includes("typed here") && f10.includes("from outside"), { f10, merged: outside.merged });

  // Another program writes the open file: once with a byte order mark, and once in EUC-KR ("한글"), which is not UTF-8
  const rewritten = async (path, bytes) => {
    await page.eval(`(async () => { window.__leaf = await __t.tab(${JSON.stringify(path)}); return true; })()`);
    write(path, bytes);
    const known = await page.eval(`(async () => { for (let i = 0; i < 100 && __t.file(${JSON.stringify(path)}).stat.size !== ${bytes.length}; i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 300)); return __t.state(__leaf.view); })()`);
    await page.eval(`(async () => { const { view } = __leaf; view.editor.dispatch({ changes: { from: 0, insert: "X" } }); await view.save(); __leaf.detach(); return true; })()`);
    await sleep(300);
    return { ...known, bytes: [...bytesOf(path)] };
  };
  const marked = await rewritten("many/f14.txt", Buffer.from("\ufeffa longer first line\n"));
  check(`${where}: a byte order mark that came while the file was open stays`, Buffer.from(marked.bytes).equals(Buffer.from("\ufeffXa longer first line\n")), marked);
  const EUC_KR = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb, 0x2c, 0x31, 0x0a]);
  const foreign = await rewritten("many/f15.txt", EUC_KR);
  check(`${where}: a file that is no UTF-8 text any more while it is open is shown no more, and not written`, foreign.notText && EUC_KR.equals(Buffer.from(foreign.bytes)), foreign);

  // A file that goes while open, and one that gets another name
  const gone = await page.eval(`(async () => {
    const leaf = await __t.tab("many/f11.txt");
    leaf.view.editor.dispatch({ changes: { from: 0, insert: "unsaved " } });
    await app.vault.delete(__t.file("many/f11.txt"));
    await new Promise((r) => setTimeout(r, 2500));
    return { type: leaf.view.getViewType(), back: !!__t.file("many/f11.txt") };
  })()`);
  check(`${where}: a file removed while open does not come back`, !gone.back, gone);
  const renamed = await page.eval(`(async () => {
    const leaf = await __t.tab("many/f12.txt");
    await app.fileManager.renameFile(__t.file("many/f12.txt"), "many/f12.log");
    await new Promise((r) => setTimeout(r, 300));
    leaf.view.editor.dispatch({ changes: { from: 0, insert: "renamed " } });
    await leaf.view.save();
    const out = __t.state(leaf.view);
    leaf.detach();
    return out;
  })()`);
  await sleep(300);
  check(`${where}: a file that got another name while open saves under the new one`, renamed.file === "many/f12.log" && bytesOf("many/f12.log").toString() === "renamed file 12\nsecond line\n", renamed);

  // Two tabs of one file
  const two = await page.eval(`(async () => {
    const a = await __t.tab("many/f13.txt");
    const b = await __t.tab("many/f13.txt");
    a.view.editor.dispatch({ changes: { from: 0, insert: "from a " } });
    await a.view.save();
    await new Promise((r) => setTimeout(r, 500));
    const other = b.view.editor.state.doc.toString();
    a.detach(); b.detach();
    return other;
  })()`);
  check(`${where}: a change saved in one tab shows in the other tab of the file`, two === "from a file 13\nsecond line\n", two);

  // The plugin turned off and on with tabs open: they come back with their files, and a change in them is saved
  const toggled = await page.eval(`(async () => {
    await __t.closeAll();
    for (let i = 20; i < 25; i++) await __t.open("many/f" + i + ".txt");
    await app.plugins.disablePlugin("${ID}");
    await new Promise((r) => setTimeout(r, 300));
    await app.plugins.enablePlugin("${ID}");
    await new Promise((r) => setTimeout(r, 500));
    const leaves = app.workspace.getLeavesOfType("${VIEW}");
    for (const leaf of leaves) await leaf.loadIfDeferred?.();
    const files = leaves.map((l) => l.view.file?.path + "=" + l.view.editor?.state.doc.toString().split("\\n")[0]).sort();
    const last = leaves.find((l) => l.view.file?.path === "many/f24.txt");
    last?.view.editor?.dispatch({ changes: { from: 0, insert: "again " } });
    await last?.view.save();
    await __t.closeAll();
    return { files };
  })()`);
  await sleep(300);
  check(`${where}: turned off and on with tabs open, the tabs show their files again and save`, toggled.files.join() === [20, 21, 22, 23, 24].map((i) => `many/f${i}.txt=file ${i}`).join() && bytesOf("many/f24.txt").toString() === "again file 24\nsecond line\n", { ...toggled, f24: bytesOf("many/f24.txt").toString() });
  // Back as they were, for the round on the phone
  await page.eval(`(async () => {
    await app.fileManager.renameFile(__t.file("many/f12.log"), "many/f12.txt");
    await app.vault.create("many/f11.txt", "");
    for (const i of [10, 11, 12, 13, 14, 15, 24]) await app.vault.modify(__t.file("many/f" + i + ".txt"), "file " + i + "\\nsecond line\\n");
    return true;
  })()`);

  const after = snapshot();
  const changed = Object.keys(before).filter((f) => !before[f].equals(after[f]));
  check(`${where}: no file that is not text, nor any file that was only opened, changed`, changed.length === 0, changed);
};

let page;
try {
  page = await app.connect();
  await app.minimize(page, true);
  const on = await ready(page);
  log("Obsidian", await version(page));
  check("the plugin runs", on.plugins.includes(ID), on);

  // How long the plugin takes to come on
  const times = await page.eval(`(async () => {
    const out = [];
    for (let i = 0; i < 7; i++) {
      await app.plugins.disablePlugin("${ID}");
      const t0 = performance.now();
      await app.plugins.enablePlugin("${ID}");
      out.push(Math.round(performance.now() - t0));
    }
    return out;
  })()`);
  const median = [...times].sort((a, b) => a - b)[3];
  log(`turning the plugin on took ${median} ms (median of ${times.join(", ")}), in a vault of ${await page.eval("app.vault.getFiles().length")} files`);

  await scenario(page, "desktop");
  check("desktop: no error on the page", (await page.eval(`window.__errors.length`)) === 0, await page.eval(`window.__errors`));

  page = await emulateMobile(t, app, page);
  await scenario(page, "mobile");
  check("mobile: no error on the page", (await page.eval(`window.__errors.length`)) === 0, await page.eval(`window.__errors`));
} catch (error) {
  t.broke(error);
} finally {
  page?.close();
  if (process.env.KEEP) {
    log("left running on port", app.port);
  } else {
    app.stop();
  }
}
t.end();
