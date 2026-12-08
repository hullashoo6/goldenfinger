/**
 * One-off hardening (2026-12-08): the pages' content security policy (style-src 'self') ignores inline style
 * attributes, so every style="..." in the page templates had no effect. This replaces each static style attribute
 * with a data-u attribute and writes one stylesheet rule per distinct declaration, so the intended layout applies.
 * Usage: node scripts/fix-inline-styles.ts [--write]   (prints the mapping; writes only with --write)
 */
import { readFileSync, writeFileSync } from "node:fs";

const FILES = ["src/apps/pages/dashboard.ts", "src/apps/pages/workspace.ts", "src/apps/pages/report-view.ts", "src/apps/pages/marketing.ts", "src/apps/pages/ui.ts", "src/apps/pages/report-analysis.ts"];
const write = process.argv.includes("--write");
const key = (decl: string) => decl.trim().replace(/var\(--([a-z0-9-]+)\)/g, "$1").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
const rules = new Map<string, string>();
let total = 0;
for (const f of FILES) {
  const src = readFileSync(f, "utf8");
  const out = src.replace(/ style="([^"$]*)"/g, (_m, decl: string) => {
    const k = key(decl);
    rules.set(k, decl.trim().replace(/;$/, ""));
    total++;
    return ` data-u="${k}"`;
  });
  if (write && out !== src) writeFileSync(f, out);
}
const css = [...rules].map(([k, d]) => `[data-u="${k}"]{${d}}`).join("");
console.log(`${total} inline style attribute(s), ${rules.size} distinct`);
for (const [k, d] of rules) console.log(`  ${k.padEnd(48)} ${d}`);
if (write) {
  const a = "src/apps/assets.ts";
  const s = readFileSync(a, "utf8");
  const marker = "/* report layout 2.0 */";
  if (!s.includes(marker)) throw new Error("marker not found in assets.ts");
  writeFileSync(a, s.replace(marker, `/* layout utilities (were inline styles, blocked by the CSP) */\n${css}\n${marker}`));
  console.log("written");
}
