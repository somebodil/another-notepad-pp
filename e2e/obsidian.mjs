// What the tests inside Obsidian share: a vault made for the test, the desktop app of Obsidian on it with a
// debugging port, and ways to ask the app things, to tap a file, and to check what came out.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const ID = "another-notepad-pp";
export const VIEW = "another-notepad-pp";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Linux draws a window that is wholly clear no more once something moves in it
const CLEAR = process.platform === "linux" ? 0.01 : 0;

// Says what was checked, and at the end whether all of it was right
export function report(label) {
  const failures = [];
  const log = (...parts) => console.log(`[${label}]`, ...parts);
  return {
    log,
    check(what, ok, detail) {
      log(ok ? "ok  " : "FAIL", what, ok ? "" : JSON.stringify(detail)?.slice(0, 600));
      if (!ok) failures.push(what);
    },
    // An error that ended the test
    broke(error) {
      log("ERROR", error);
      failures.push(String(error));
    },
    end() {
      log(failures.length === 0 ? "ALL OK" : `FAILED: ${failures.join("; ")}`);
      process.exit(failures.length === 0 ? 0 : 1);
    },
  };
}

export function testVault(work, label) {
  rmSync(work, { recursive: true, force: true });
  const vault = join(work, "vault");
  return {
    ...report(label),
    vault,
    write(file, content) {
      mkdirSync(join(vault, file, ".."), { recursive: true });
      writeFileSync(join(vault, file), content);
    },
    bytesOf: (file) => readFileSync(join(vault, file)),
  };
}

// Puts the plugin into the vault, opens the vault in Obsidian, and returns the app and a way to stop it
export function openObsidian(t, { work, pluginDir, obsidian, port }) {
  t.write(".obsidian/community-plugins.json", JSON.stringify([ID]));
  t.write(".obsidian/app.json", JSON.stringify({ nativeMenus: false, showUnsupportedFiles: true, settingsPopoutWindow: false }));
  for (const file of ["main.js", "manifest.json", "styles.css"]) {
    t.write(`.obsidian/plugins/${ID}/${file}`, readFileSync(join(pluginDir, file)));
  }
  const profile = join(work, "profile");
  mkdirSync(profile, { recursive: true });
  writeFileSync(join(profile, "obsidian.json"), JSON.stringify({ vaults: { e2e0000000000003: { path: t.vault, ts: Date.now(), open: true } }, updateDisabled: true }));
  const child = spawn(obsidian, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--remote-allow-origins=*", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--no-first-run"], { stdio: "ignore", detached: true });
  return {
    port,
    connect: () => connect(port),
    // Keeps the window of the test out of the way: minimized, or with `drawn` clear as glass
    // (a minimized window is not drawn: the drawer of the mobile app does not open in it, and no screenshot comes)
    minimize: (page, drawn = false) =>
      page.eval(`(async () => {
        while (!require("electron").remote) await new Promise((r) => setTimeout(r, 20));
        const win = require("electron").remote.getCurrentWindow();
        ${drawn ? `win.setOpacity(${CLEAR}); win.setIgnoreMouseEvents(true); win.showInactive();` : "win.minimize();"}
        return true;
      })()`),
    stop() {
      try {
        if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        else process.kill(-child.pid, "SIGKILL");
      } catch {}
    },
  };
}

// Connects to the page of Obsidian behind a debugging port (of the desktop app, or forwarded from the WebView of the mobile app)
export async function connect(port, page = (url) => url.startsWith("app://obsidian.md/index.html")) {
  for (let i = 0; i < 240; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const target = list.find((t) => t.type === "page" && page(t.url));
      if (target?.webSocketDebuggerUrl) {
        return await new Promise((resolve, reject) => {
          const ws = new WebSocket(target.webSocketDebuggerUrl);
          let id = 0;
          const waiting = new Map();
          ws.onmessage = (event) => {
            const msg = JSON.parse(event.data);
            if (msg.id !== undefined && waiting.has(msg.id)) {
              waiting.get(msg.id)(msg);
              waiting.delete(msg.id);
            }
          };
          ws.onerror = reject;
          const send = async (method, params) => {
            const n = ++id;
            const answer = new Promise((r) => waiting.set(n, r));
            ws.send(JSON.stringify({ id: n, method, params }));
            const msg = await answer;
            if (msg.error) throw new Error(JSON.stringify(msg.error));
            return msg.result;
          };
          ws.onopen = () =>
            resolve({
              async eval(expression) {
                const ask = () => send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
                // On Windows the page may load once more at the start
                const result = await ask().catch((error) => String(error).includes("context was destroyed") ? sleep(1000).then(ask) : Promise.reject(error));
                if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
                return result.result.value;
              },
              send,
              async screenshot(file) {
                const result = await send("Page.captureScreenshot", { format: "png" });
                writeFileSync(file, Buffer.from(result.data, "base64"));
              },
              close: () => ws.close(),
            });
        });
      }
    } catch {
      // not yet
    }
    await sleep(250);
  }
  throw new Error("Obsidian did not open the vault");
}

// Waits for the vault, says yes to trusting its author, and turns the plugin on. Files that Obsidian
// hands to another app land in window.__handed.
export const ready = (page) =>
  page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    while (typeof app === "undefined" || !app.workspace || !app.vault) await sleep(50);
    await new Promise((r) => app.workspace.onLayoutReady(r));
    const close = () => document.querySelectorAll(".modal-container .modal-close-button").forEach((b) => b.click());
    for (let i = 0; i < 30; i++) {
      const trust = [...document.querySelectorAll(".modal-container button")].find((b) => b.textContent === "Trust author and enable plugins");
      if (trust) { trust.click(); await sleep(500); break; }
      await sleep(100);
    }
    close();
    // Obsidian loads the plugin itself after the trust. Loading it here as well while that runs makes
    // two of it (Obsidian checks for a loaded one before it reads main.js, and keeps the second), and
    // the second fails on its view, already registered by the first, which nothing unloads.
    for (let i = 0; i < 50 && !app.plugins.plugins["${ID}"]; i++) await sleep(100);
    if (!app.plugins.plugins["${ID}"]) {
      await app.plugins.loadManifests();
      await app.plugins.setEnable(true);
      if (!app.plugins.plugins["${ID}"]) await app.plugins.enablePlugin("${ID}");
    }
    close();
    await sleep(500);
    window.__handed = [];
    app.openWithDefaultApp = (path) => { window.__handed.push(path); };
    window.__errors = [];
    // The browser says this when a size changes once more within a frame, and goes on in the next one: no fault
    const harmless = "ResizeObserver loop completed with undelivered notifications.";
    window.addEventListener("error", (e) => { if (e.message !== harmless) window.__errors.push(String(e.message)); });
    window.addEventListener("unhandledrejection", (e) => window.__errors.push(String(e.reason)));
    return { plugins: Object.keys(app.plugins.plugins), mobile: app.isMobile === true || document.body.classList.contains("is-mobile") };
  })()`);

// The version of Obsidian, as 1.16.2
export const version = (page) => page.eval(`navigator.userAgent.match(/obsidian\\/([\\d.]+)/)[1]`);

// Turns the desktop app into its emulation of the mobile app, as wide as a tablet, and returns its new page
export async function emulateMobile(t, app, page) {
  await page.eval(`(() => { setTimeout(() => app.emulateMobile(true), 100); return true; })()`);
  await sleep(5000);
  page.close();
  const mobile = await app.connect();
  await app.minimize(mobile, true);
  const on = await ready(mobile);
  t.check("mobile: the app runs as on a phone, with the plugin", on.mobile && on.plugins.includes(ID), on);
  await mobile.send("Emulation.setDeviceMetricsOverride", { width: 800, height: 1280, deviceScaleFactor: 1, mobile: true });
  return mobile;
}

// Presses a key as a keyboard does: through the debugging port, so that it passes Obsidian's own handling of keys first
export const MOD = process.platform === "darwin" ? "Meta" : "Ctrl";
const CODES = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowRight: 39, F3: 114, F6: 117, F7: 118, F12: 123 };
export const press = async (page, key, mods = []) => {
  const letter = key.length === 1;
  const modifiers = mods.reduce((sum, mod) => sum | { Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 }[mod], 0);
  const event = { key, code: letter ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: CODES[key] ?? key.toUpperCase().charCodeAt(0), modifiers };
  const text = key === "Enter" ? "\r" : "";
  // With its character: on a Mac a key that the page leaves goes on to the menus, where a key without one
  // would be taken for the empty shortcut of About Obsidian
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, text, unmodifiedText: letter ? key : text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await sleep(200);
};

// Drags something by a finger: held for a moment, as Obsidian wants it, then to another point and a rest there
export const drag = async (page, from, to) => {
  const touch = (type, at) => page.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
  await touch("touchStart", from);
  await sleep(700);
  for (let i = 1; i <= 12; i++) {
    await touch("touchMove", { x: from.x + (to.x - from.x) * i / 12, y: from.y + (to.y - from.y) * i / 12 });
    await sleep(30);
  }
  await sleep(200);
  await touch("touchEnd");
  await sleep(600);
};

// What the most recent tab shows
export const SHOWN = `(() => {
  const view = app.workspace.getMostRecentLeaf()?.view;
  const box = view?.contentEl?.querySelector(".anpp-not-text");
  const cm = view?.contentEl?.querySelector(".cm-editor");
  const shown = cm && getComputedStyle(cm).display !== "none";
  return {
    type: view?.getViewType(),
    file: view?.file?.path ?? null,
    editors: view?.contentEl?.querySelectorAll(".cm-editor").length ?? 0,
    text: shown ? cm.querySelector(".cm-content")?.innerText ?? null : null,
    doc: shown && view.editor?.state ? view.editor.state.doc.length : null,
    keyword: !!view?.contentEl?.querySelector(".cm-line span[class]"),
    notText: box ? box.innerText : null,
    handed: [...window.__handed],
  };
})()`;

// Taps a file in the file explorer, as a person does (on a phone, after opening the drawer), and tells what opened
export const tap = (page, path, wait = 700) =>
  page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__handed = [];
    const explorer = app.workspace.getLeavesOfType("file-explorer")[0]?.view;
    const file = app.vault.getAbstractFileByPath(${JSON.stringify(path)});
    if (file) explorer?.revealInFolder(file);
    app.workspace.leftSplit.expand();
    await sleep(500);
    const item = explorer?.fileItems?.[${JSON.stringify(path)}];
    if (!item) return { error: "not in the file explorer" };
    item.selfEl.click();
    await sleep(${wait});
    return ${SHOWN};
  })()`);
