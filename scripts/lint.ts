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

const problems: string[] = [];
for (const f of files) {
  const rel = relative(root, f).replace(/\\/g, "/");
  const text = readFileSync(f, "utf8");
  if (text.includes("\r\n")) problems.push(`${rel}: CRLF line endings`);
  text.split("\n").forEach((line, i) => {
    if (/[ \t]+$/.test(line) && !rel.endsWith(".md")) problems.push(`${rel}:${i + 1}: trailing whitespace`);
  });
  if (!rel.endsWith(".ts")) continue;
  if (/\b(it|test|describe)\.only\(/.test(text)) problems.push(`${rel}: focused test (.only)`);
  if (rel.startsWith("src/")) {
    if (/\binnerHTML\b|\bdocument\.write\(|\beval\(|new Function\(/.test(text)) problems.push(`${rel}: unsafe DOM/code execution API`);
    if (/Math\.random\(/.test(text)) problems.push(`${rel}: Math.random (use seeded rng or crypto)`);
    if (/(?<![.\w])fetch\(/.test(text) && !rel.startsWith("src/apps/assets.ts")) problems.push(`${rel}: server-side fetch of arbitrary URLs is not allowed`);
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
