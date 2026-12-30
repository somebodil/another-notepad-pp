// Runs the plugin inside the Obsidian app for Android, on a device or an emulator that adb reaches, through
// the debugging socket of the app's WebView, and taps files with a finger (touch events), as a person does.
// usage: node e2e/android.mjs <label> <folder for screenshots> [folder with main.js, manifest.json, styles.css]
// The app must be installed. ADB is the command that runs adb (default "adb"; adb inside WSL:
// ADB="wsl.exe -d <distro> -u root -- /opt/android/platform-tools/adb"). With no vault open, it makes one,
// AcmeTest, in the storage of the device, and stops if another vault is open (it writes into the vault).
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { ID, VIEW, SHOWN, connect, drag, ready, report, sleep } from "./obsidian.mjs";

const [label = "android", shots = ".", pluginDir = fileURLToPath(new URL("..", import.meta.url))] = process.argv.slice(2);
const ADB = process.env.ADB ?? "adb";
const PORT = 9222;
const adb = (args, encoding = "utf8") => execSync(`${ADB} ${args}`, { encoding, maxBuffer: 64 << 20, timeout: 60000 });
const { log, check, end } = report(label);
const screenshot = (name) => writeFileSync(join(shots, `${label}-${name}.png`), adb("exec-out screencap -p", "buffer"));

// The WebView of the app, through a port of this computer
const page = async () => {
  const pid = adb("shell pidof md.obsidian").trim();
  const socket = adb("shell cat /proc/net/unix").match(new RegExp(`webview_devtools_remote_${pid}\\b`))?.[0];
  if (!socket) throw new Error("the app has no debugging socket");
  adb(`forward tcp:${PORT} localabstract:${socket}`);
  return connect(PORT, (url) => url.startsWith("http://localhost"));
};

// Taps a button of the system (outside the WebView) by its text
const tapText = (text) => {
  adb("shell uiautomator dump /sdcard/ui.xml");
  const xml = adb("shell cat /sdcard/ui.xml");
  const at = xml.match(new RegExp(`text="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, "i"));
  if (!at) throw new Error(`no ${text} on the screen`);
  const [x1, y1, x2, y2] = at.slice(1).map(Number);
  adb(`shell input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`);
};

const start = async () => {
  adb("shell am start -n md.obsidian/.MainActivity");
  await sleep(8000);
  return page();
};
let app = await start();
const opened = () => app.eval(`typeof window.app !== "undefined" && !!window.app.vault`);
const click = async (text) => {
  for (let i = 0; i < 20; i++) {
    if (await app.eval(`(() => { const b = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)}); b?.click(); return !!b; })()`)) return;
    await sleep(500);
  }
  throw new Error(`no button ${text}`);
};
// With no vault open, the app lists those that it knows: the one of an earlier run opens from there
if (!(await opened()) && (await app.eval(`(() => { const e = [...document.querySelectorAll("body *")].find((e) => e.childElementCount === 0 && e.textContent.trim() === "AcmeTest"); e?.click(); return !!e; })()`))) {
  await click("Open vault");
  await sleep(8000);
  app.close();
  app = await page();
}
if (!(await opened())) {
  // A fresh app: a vault in the storage of the device, through the system's folder picker
  await click("Create a vault");
  await sleep(1500);
  await click("Continue without sync");
  await sleep(1500);
  await app.eval(`(() => { const i = document.querySelector("input[type=text]"); i.value = "AcmeTest"; i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  await click("Create a vault");
  await sleep(4000);
  tapText("USE THIS FOLDER");
  await sleep(2000);
  tapText("ALLOW");
  await sleep(8000);
  app.close();
  app = await page();
}

const vaultName = await app.eval(`app.vault.getName()`);
if (vaultName !== "AcmeTest") throw new Error(`the app has the vault ${vaultName} open, not AcmeTest: the test writes into the vault, so it stops`);

// The files of the test and the plugin, written into the vault by the app itself, which then starts again: a reload
// alone would keep the keyboard of an earlier run up, over the last files of the file explorer
const BLOB = [0x00, 0x01, 0x02, 0x00, 0xff, 0x10, 0x00];
// "한글" in EUC-KR: no NUL byte, but not UTF-8
const EUC = [0xc7, 0xd1, 0xb1, 0xdb, 0x2c, 0x31, 0x0a];
const files = {
  "README.md": "# Test\n",
  "code/a.py": "print('hi')\n",
  "notes.txt": "plain text\n",
  "app.log": "2026-12-14 INFO started\n",
  "Dockerfile": "FROM alpine\nRUN echo hi\n",
  "data.weird": "some text\n",
  "crlf.bat": "echo a\r\necho b\r\n",
  "bom.csv": "\ufeffa,b\n1,2\n",
  "blob.dat": Buffer.from(BLOB),
  "old.csv": Buffer.from(EUC),
  "pack.zip": Buffer.from("PK\x03\x04\x00\x00", "binary"),
  ".obsidian/community-plugins.json": JSON.stringify([ID]),
  ".obsidian/app.json": JSON.stringify({ showUnsupportedFiles: true }),
};
files[`.obsidian/plugins/${ID}/data.json`] = "{}";
for (const file of ["main.js", "manifest.json", "styles.css"]) files[`.obsidian/plugins/${ID}/${file}`] = readFileSync(join(pluginDir, file));
log("vault", await app.eval(`app.vault.adapter.basePath ?? app.vault.getName()`));
for (const [path, content] of Object.entries(files)) {
  const base64 = Buffer.from(content).toString("base64");
  await app.eval(`(async () => {
    const a = app.vault.adapter, path = ${JSON.stringify(path)};
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) { const dir = parts.slice(0, i).join("/"); if (!(await a.exists(dir))) await a.mkdir(dir); }
    await a.writeBinary(path, Uint8Array.from(atob(${JSON.stringify(base64)}), (c) => c.charCodeAt(0)).buffer);
    return true;
  })()`);
}
app.close();
adb("shell am force-stop md.obsidian");
app = await start();
const on = await ready(app);
// A tablet may have the settings open on top, from making the vault
await app.eval(`(() => { app.setting?.close?.(); return true; })()`);
log("app", await app.eval(`(async () => JSON.stringify({ versions: navigator.userAgent.match(/Android [\\d.]+|Chrome\\/[\\d.]+|obsidian\\/[\\d.]+/gi), phone: document.body.classList.contains("is-phone"), tablet: document.body.classList.contains("is-tablet"), size: [innerWidth, innerHeight], plugin: JSON.parse(await app.vault.adapter.read(".obsidian/plugins/${ID}/manifest.json")).version }))()`));
check("the plugin runs in the app", on.plugins.includes(ID) && on.mobile, on);

// Newer Obsidian on a phone has its sidebars and the settings in pages of their own, whose elements the page of the
// app still reaches. This does something with the page that an element is in (an expression), where touches go.
const inPageOf = async (element, act) => {
  const mark = String(Date.now());
  if (await app.eval(`(() => { const { ownerDocument: d } = ${element}; d.documentElement.dataset.e2e = "${mark}"; return d === document; })()`)) return act(app);
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  for (const { url } of list.filter((target) => target.type === "page" && target.url.startsWith("about:blank#"))) {
    const other = await connect(PORT, (there) => there === url);
    try {
      if (await other.eval(`document.documentElement.dataset.e2e === "${mark}"`)) return await act(other);
    } finally {
      other.close();
    }
  }
  throw new Error(`no page has ${element}`);
};
// A finger on a point of a page, and on a file of the file explorer, which is in a drawer or a sidebar
const finger = async (at, on = app) => {
  await on.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
  await sleep(60);
  await on.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const touch = async (path) => {
  const at = await app.eval(`(async () => {
    window.__handed = [];
    const leaf = app.workspace.getLeavesOfType("file-explorer")[0];
    app.workspace.leftSplit.expand();
    await leaf?.loadIfDeferred?.();
    const file = app.vault.getAbstractFileByPath(${JSON.stringify(path)});
    if (file) leaf?.view.revealInFolder?.(file);
    await new Promise((r) => setTimeout(r, 700));
    const el = leaf?.view.fileItems?.[${JSON.stringify(path)}]?.selfEl;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + Math.min(r.width / 2, 80), y: r.top + r.height / 2 };
  })()`);
  if (!at) return { error: "not in the file explorer" };
  await inPageOf(`app.workspace.getLeavesOfType("file-explorer")[0].view.fileItems[${JSON.stringify(path)}].selfEl`, (sidebar) => finger(at, sidebar));
  await sleep(1200);
  return app.eval(SHOWN);
};
const bytes = (path) => app.eval(`(async () => [...new Uint8Array(await app.vault.adapter.readBinary(${JSON.stringify(path)}))])()`);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const asText = async (path) => Buffer.from(await bytes(path)).toString();

const before = { blob: await bytes("blob.dat"), euc: await bytes("old.csv"), bom: await bytes("bom.csv") };
for (const [path, what] of [["notes.txt", "a .txt file"], ["app.log", "a .log file"], ["data.weird", "a file of an extension nobody knows"], ["code/a.py", "a .py file"], ["Dockerfile", "a file without an extension"]]) {
  const r = await touch(path);
  check(`${what} opens in the code editor, not in another app`, r.type === VIEW && r.file === path && r.text?.length > 0 && r.handed.length === 0, r);
  if (path === "notes.txt") screenshot("txt");
}
const docker = await app.eval(SHOWN);
check("the Dockerfile is coloured", docker.keyword, docker);
const zip = await touch("pack.zip");
check("an archive still goes to another app", zip.handed.includes("pack.zip") && zip.file !== "pack.zip", zip);
const md = await touch("README.md");
check("a note still opens as a note", md.type === "markdown" && md.handed.length === 0, md);
const blob = await touch("blob.dat");
check("a binary file is not shown, and says so", blob.type === VIEW && blob.notText?.includes("not UTF-8 text") && blob.text === null, blob);
const euc = await touch("old.csv");
check("a text in EUC-KR is not shown either", euc.type === VIEW && euc.notText !== null && euc.text === null, euc);
const bom = await touch("bom.csv");
check("a CSV with a byte order mark shows without it", bom.type === VIEW && bom.text?.startsWith("a,b"), bom);

// A finger in the text brings up the keyboard: the editor fills the room above it, and what is typed is saved
await touch("notes.txt");
let typing;
// The first touch after the app loads sometimes brings up no keyboard
for (let i = 0; i < 3 && !(typing?.keyboard > 0); i++) {
  const at = await app.eval(`(() => { const r = app.workspace.getMostRecentLeaf().view.contentEl.querySelector(".cm-content").getBoundingClientRect(); return { x: r.left + 4, y: r.top + 8 }; })()`);
  await finger(at);
  await sleep(2000);
  typing = await app.eval(`(() => {
    const view = app.workspace.getMostRecentLeaf().view;
    const r = view.contentEl.querySelector(".cm-editor").getBoundingClientRect();
    const keyboard = parseFloat(getComputedStyle(document.body).getPropertyValue("--keyboard-height")) || 0;
    return { keyboard, height: Math.round(r.height), bottom: Math.round(r.bottom), shown: innerHeight - keyboard, focused: view.editor.hasFocus };
  })()`);
}
screenshot("keyboard");
check("with the keyboard up, the editor fills the room above it", typing.keyboard > 0 && typing.focused && typing.bottom >= typing.shown - 60, typing);
const bar = await app.eval(`(() => {
  const view = app.workspace.getMostRecentLeaf().view, bar = view.contentEl.querySelector(".anpp-toolbar");
  const r = bar?.getBoundingClientRect();
  return { shown: !!bar && getComputedStyle(bar).display !== "none", top: Math.round(r?.top), bottom: Math.round(r?.bottom), editor: Math.round(view.contentEl.querySelector(".cm-editor").getBoundingClientRect().bottom),
    over: view.contentEl.scrollWidth - view.contentEl.clientWidth, hide: Math.round(bar?.querySelector(".mod-hide").getBoundingClientRect().right), width: innerWidth };
})()`);
check("the toolbar sits right above the keyboard, below the editor", bar.shown && bar.bottom <= typing.shown + 1 && bar.bottom >= typing.shown - 12 && bar.editor <= bar.top + 1, { bar, typing });
check("the toolbar makes the view no wider, and the key that hides the keyboard is in sight", bar.over === 0 && bar.hide <= bar.width, bar);
await app.eval(`(() => { app.workspace.getMostRecentLeaf().view.editor.dispatch({ selection: { anchor: 0 } }); return true; })()`);
await app.send("Input.insertText", { text: "edited " });
await sleep(3500);
check("typing into a .txt file is saved", (await asText("notes.txt")) === "edited plain text\n", await asText("notes.txt"));

// The keys of the toolbar, with a finger: the keyboard stays up
const key = async (name, hold = 60) => {
  const at = await app.eval(`(() => {
    const el = [...app.workspace.getMostRecentLeaf().view.contentEl.querySelectorAll(".anpp-toolbar-key")].find((k) => k.getAttribute("aria-label") === ${JSON.stringify(name)});
    el.scrollIntoView({ inline: "center", block: "nearest" });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await app.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
  await sleep(hold);
  await app.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(400);
  return app.eval(`(() => {
    const e = app.workspace.getMostRecentLeaf().view.editor;
    return { line: e.state.doc.line(1).text, at: e.state.selection.main.head, focused: e.hasFocus, keyboard: parseFloat(getComputedStyle(document.body).getPropertyValue("--keyboard-height")) || 0 };
  })()`);
};
await app.eval(`(() => { const e = app.workspace.getMostRecentLeaf().view.editor; e.dispatch({ selection: { anchor: e.state.doc.line(1).to } }); return true; })()`);
const paren = await key("(");
check("a bracket of the toolbar comes with its closing one, and the keyboard stays up", paren.line === "edited plain text()" && paren.focused && paren.keyboard > 0, paren);
screenshot("toolbar");
const undone = await key("Undo");
check("Undo of the toolbar takes it back", undone.line === "edited plain text" && undone.focused, undone);
const held = await key("Left", 900);
check("held, Left of the toolbar goes on moving", undone.at - held.at >= 3 && held.focused, { undone, held });
// The keys chosen in the settings, with a finger: one that types a text of one's own is added, and Unindent removed
const touchAt = async (what, expression) => {
  const at = await app.eval(`(async () => {
    for (let i = 0; i < 100; i++) {
      const el = ${expression};
      if (el) {
        el.scrollIntoView({ block: "center" });
        await new Promise((r) => setTimeout(r, 500));
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    return null;
  })()`);
  if (!at) throw new Error(`nothing to touch: ${what}`);
  await inPageOf(expression, (there) => finger(at, there));
  await sleep(800);
};
const row = (name) => `[...activeDocument.querySelectorAll(".setting-item")].find((r) => r.isShown() && r.querySelector(".setting-item-name")?.textContent === ${JSON.stringify(name)})`;
await app.eval(`(() => { app.setting.open(); app.setting.openTabById("${ID}"); return true; })()`);
await sleep(1000);
screenshot("settings");
await touchAt("the page of the keys", row("Keys of the toolbar"));
screenshot("toolbar-settings");
await touchAt("the row that adds a key", row("Add a key"));
await inPageOf("activeDocument.body", (there) => there.send("Input.insertText", { text: "=> " }));
await sleep(500);
screenshot("toolbar-add");
await touchAt("the new key", `[...activeDocument.querySelectorAll(".suggestion-item")].at(-1)`);
await touchAt("the button that removes Unindent", `${row("Unindent")}?.querySelector(".lucide-x")?.closest(".clickable-icon")`);
const keys = await app.eval(`app.plugins.plugins["${ID}"].settings.toolbarKeys.map((k) => k.action ?? k.text)`);
check("in the settings, a key of one's own is added before the others, and a key is removed", keys.length === 40 && keys[0] === "=> " && keys[1] === "indent" && keys[2] === "left", keys);
const handle = (name) => app.eval(`(() => { const r = ${row(name)}.querySelector(".mod-drag-handle").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const from = await handle("Up"), to = await handle("Left");
await inPageOf(row("Up"), (there) => drag(there, from, to));
const dragged = await app.eval(`app.plugins.plugins["${ID}"].settings.toolbarKeys.slice(0, 6).map((k) => k.action ?? k.text)`);
check("a key dragged by its handle goes to where the finger leaves it", dragged.join() === "=> ,indent,up,left,right,down", dragged);
await app.eval(`(() => { app.setting.close(); return true; })()`);
await sleep(800);
const TEXT = `app.workspace.getMostRecentLeaf().view.contentEl.querySelector(".cm-line")`;
for (let i = 0; i < 3 && !(await app.eval(`(parseFloat(getComputedStyle(document.body).getPropertyValue("--keyboard-height")) || 0) > 0`)); i++) {
  await touchAt("the text", TEXT);
  await sleep(1500);
}
await app.eval(`(() => { app.workspace.getMostRecentLeaf().view.editor.dispatch({ selection: { anchor: 0 } }); return true; })()`);
const own = await key("=> ");
const shown = await app.eval(`[...app.workspace.getMostRecentLeaf().view.contentEl.querySelectorAll(".anpp-toolbar-key")].map((k) => k.getAttribute("aria-label"))`);
screenshot("toolbar-own");
check("the toolbar has the keys of the settings, and the new one types its text with the keyboard up", shown.length === 41 && shown[0] === "=> " && !shown.includes("Unindent") && shown.at(-1) === "Hide keyboard" && own.line === "=> edited plain text" && own.at === 3 && own.focused && own.keyboard > 0, { shown, own });
const hidden = await key("Hide keyboard");
await sleep(800);
const gone = await app.eval(`(() => { const bar = app.workspace.getMostRecentLeaf().view.contentEl.querySelector(".anpp-toolbar"); return { shown: getComputedStyle(bar).display !== "none", keyboard: parseFloat(getComputedStyle(document.body).getPropertyValue("--keyboard-height")) || 0 }; })()`);
check("Hide keyboard puts the keyboard down, and the toolbar goes", !hidden.focused && !gone.shown && gone.keyboard === 0, { hidden, gone });
adb("shell input keyevent 111");
await touch("crlf.bat");
await app.eval(`(() => { const v = app.workspace.getMostRecentLeaf().view; v.editor.focus(); v.editor.dispatch({ selection: { anchor: 0 } }); return true; })()`);
await app.send("Input.insertText", { text: "rem " });
await sleep(3500);
check("a file with Windows line breaks keeps them after typing", (await asText("crlf.bat")) === "rem echo a\r\necho b\r\n", JSON.stringify(await asText("crlf.bat")));
adb("shell input keyevent 111");

// Turned the other way and back, the editor still shows the file. The device's rotation settings are put back after.
await touch("app.log");
const upright = await app.eval(`[innerWidth, innerHeight]`);
const setting = (name) => adb(`shell settings get system ${name}`).trim();
const was = { auto: setting("accelerometer_rotation"), user: setting("user_rotation") };
const angle = Math.round((await app.eval(`screen.orientation?.angle ?? 0`)) / 90) % 4;
let turned, back;
try {
  adb("shell settings put system accelerometer_rotation 0");
  adb(`shell settings put system user_rotation ${(angle + 1) % 4}`);
  await sleep(3000);
  turned = { ...(await app.eval(SHOWN)), size: await app.eval(`[innerWidth, innerHeight]`) };
  screenshot("turned");
  adb(`shell settings put system user_rotation ${angle}`);
  await sleep(3000);
  back = await app.eval(SHOWN);
} finally {
  adb(`shell settings put system user_rotation ${/^\d$/.test(was.user) ? was.user : angle}`);
  adb(`shell settings put system accelerometer_rotation ${was.auto === "1" ? 1 : 0}`);
}
check("turned the other way and back, the editor shows the file", turned.text?.includes("started") && back.text?.includes("started") && turned.size[0] === upright[1] && turned.size[1] === upright[0], { upright, turned, back });

// With the tabs closed, the files that are not text, and the one only opened, keep every byte
await app.eval(`(async () => { for (const l of app.workspace.getLeavesOfType("${VIEW}")) l.detach(); await new Promise((r) => setTimeout(r, 2500)); return true; })()`);
const after = { blob: await bytes("blob.dat"), euc: await bytes("old.csv"), bom: await bytes("bom.csv") };
check("the binary file, the EUC-KR file and the CSV with a byte order mark keep every byte", same(before.blob, after.blob) && same(before.euc, after.euc) && same(before.bom, after.bom), after);
check("no error on the page", (await app.eval(`window.__errors.length`)) === 0, await app.eval(`window.__errors`));
app.close();
end();
