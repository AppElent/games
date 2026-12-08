// Inline kit.css and kit.js into each study page; the first line names the output path.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
const src = join(import.meta.dirname, "pages");
const repo = process.argv[2];
const css = readFileSync(join(src, "kit.css"), "utf8");
const js = readFileSync(join(src, "kit.js"), "utf8");
for (const f of readdirSync(src).filter((f) => f.endsWith(".page.html"))) {
  const raw = readFileSync(join(src, f), "utf8");
  const out = raw.match(/^<!--OUT (.+?)-->/)[1];
  const html = raw.replace(/^<!--OUT .+?-->\n/, "").replace("<!--KIT-->", `<style>\n${css}</style>\n<script>\n${js}</script>`);
  const dest = join(repo, out);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, html);
  console.log("wrote", out, html.length);
}
