import { builtinModules } from "node:module";
import esbuild from "esbuild";

// `node esbuild.config.mjs production` builds once. Without the argument it rebuilds on every change.
const production = process.argv[2] === "production";

// What Obsidian lends a plugin. @codemirror/language, which it lends too, stays in the bundle: under Obsidian's
// copy, the tokens of the old stream modes (shell, Ruby, Dockerfile...) carry the tags of another @lezer/highlight
// than the one that colours them, and they show without colour (seen 2026-12-14, Obsidian 1.15.1). So its
// indentUnit facet is not the one that Obsidian's @codemirror/commands reads: Tab is a keybinding of our own
// (src/indent.ts).
const lent = [
  "obsidian",
  "electron",
  ...["autocomplete", "collab", "commands", "lint", "search", "state", "view"].map((name) => `@codemirror/${name}`),
  ...["common", "highlight", "lr"].map((name) => `@lezer/${name}`),
];

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  outfile: "main.js",
  bundle: true,
  format: "cjs",
  target: "es2020",
  // The modules of Node.js: only for the terminal, on a computer, and only when one is opened
  external: [...lent, ...builtinModules, ...builtinModules.map((name) => `node:${name}`)],
  // So that the import() of a module of Node.js becomes a require(), which is what Obsidian gives a plugin
  supported: { "dynamic-import": false },
  minify: production,
  sourcemap: production ? false : "inline",
  logLevel: "info",
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
