/**
 * Repository policy checks (`npm run lint`). Not a general-purpose linter: TypeScript strict mode
 * covers correctness; this enforces project-specific safety rules that a type checker cannot.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..");
const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (["node_modules", ".git", "dist", ".wrangler", "test-results", "data", "playwright-report"].includes(f)) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|mjs|py|sql|md|toml|yml)$/.test(f)) files.push(p);
  }
};
walk(root);

// Encoding damage: UTF-8 decoded as Windows-1252 and saved again (for example a middle dot turning into two
// characters, or an emoji into four), as Windows PowerShell 5.1's Get-Content does to BOM-less UTF-8 files.
// Repair with scripts/fix-mojibake.ts. The pattern is built from code points so this file stays ASCII.
const u = (n: number) => String.fromCharCode(n);
const CP1252_HIGH = [0x152, 0x153, 0x160, 0x161, 0x178, 0x17d, 0x17e, 0x192, 0x2c6, 0x2dc, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203a, 0x20ac, 0x2122];
const MOJIBAKE = new RegExp(`[${u(0xc2)}-${u(0xf4)}][${u(0x80)}-${u(0xbf)}${CP1252_HIGH.map(u).join("")}]|${u(0xfffd)}`);

const problems: string[] = [];
for (const f of files) {
  const rel = relative(root, f).replace(/\\/g, "/");
  const text = readFileSync(f, "utf8");
  if (text.includes("\r\n")) problems.push(`${rel}: CRLF line endings`);
  if (MOJIBAKE.test(text)) problems.push(`${rel}: text encoding damage (UTF-8 read as Windows-1252); repair with scripts/fix-mojibake.ts`);
  text.split("\n").forEach((line, i) => {
    if (/[ \t]+$/.test(line) && !rel.endsWith(".md")) problems.push(`${rel}:${i + 1}: trailing whitespace`);
  });
  if (!rel.endsWith(".ts")) continue;
  if (/\b(it|test|describe)\.only\(/.test(text)) problems.push(`${rel}: focused test (.only)`);
  if (rel.startsWith("src/")) {
    if (/\binnerHTML\b|\bdocument\.write\(|\beval\(|new Function\(/.test(text)) problems.push(`${rel}: unsafe DOM/code execution API`);
    if (/Math\.random\(/.test(text)) problems.push(`${rel}: Math.random (use seeded rng or crypto)`);
    // The pages' content security policy (style-src 'self') ignores inline style attributes; use a class or data-u.
    if (/ style="/.test(text) && (rel.startsWith("src/apps/") || rel.startsWith("src/worlds/"))) problems.push(`${rel}: inline style attribute (blocked by the CSP; use a class or a data-u rule in assets.ts)`);
    // Only fixed provider hosts may be called: Google's token endpoint (google.ts) and the Dodo Payments API (billing.ts).
    const FETCH_ALLOWED = ["src/apps/assets.ts", "src/platform/google.ts", "src/platform/billing.ts"];
    if (/(?<![.\w])fetch\(/.test(text) && !FETCH_ALLOWED.includes(rel)) problems.push(`${rel}: server-side fetch of arbitrary URLs is not allowed`);
    if (/console\.log\(/.test(text) && !rel.startsWith("src/entry/")) problems.push(`${rel}: console.log outside entrypoints`);
    if (rel.startsWith("src/worlds/") && /\bDate\.now\(|new Date\(\)/.test(text) && !rel.endsWith("scripted.ts")) problems.push(`${rel}: wall-clock time inside world logic (breaks determinism)`);
    for (const m of text.matchAll(/raw\(([^)]{0,80})/g)) {
      if (/\$\{|\+/.test(m[1] ?? "") && !/fixtureRef|"[^"]*"\s*\)?$/.test(m[1] ?? "")) problems.push(`${rel}: raw() with dynamic content: raw(${m[1]}`);
    }
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} policy problem(s).`);
  process.exit(1);
}
console.log(`policy checks passed (${files.length} files)`);
