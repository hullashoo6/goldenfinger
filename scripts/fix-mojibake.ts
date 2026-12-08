/**
 * Repairs UTF-8 text that was decoded as Windows-1252 and re-encoded as UTF-8 (possibly several times), as Windows
 * PowerShell 5.1's Get-Content does for BOM-less UTF-8 files. Each suspect run of characters is mapped back to its
 * Windows-1252 bytes and decoded as UTF-8; a repair is kept only if it decodes cleanly. Repeats until stable.
 * Usage: node scripts/fix-mojibake.ts [--write] <files...>
 */
import { readFileSync, writeFileSync } from "node:fs";

const CP1252: Record<number, number> = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e,
  0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
const byteOf = (ch: string): number | null => { const c = ch.codePointAt(0) as number; if (c < 0x80) return c; if (c >= 0xa0 && c <= 0xff) return c; if (c >= 0x80 && c <= 0x9f) return c; return CP1252[c] ?? null; };
const CONT = "\\u0080-\\u00BF\\u0152\\u0153\\u0160\\u0161\\u0178\\u017D\\u017E\\u0192\\u02C6\\u02DC\\u2013\\u2014\\u2018-\\u201A\\u201C-\\u201E\\u2020-\\u2022\\u2026\\u2030\\u2039\\u203A\\u20AC\\u2122";
const RUN = new RegExp(`[\\u00C2-\\u00F4][${CONT}]{1,3}`, "g");

function repairOnce(s: string): { out: string; n: number } {
  let n = 0;
  const out = s.replace(RUN, (seg) => {
    const bytes = [...seg].map(byteOf);
    if (bytes.some((b) => b === null)) return seg;
    const dec = Buffer.from(bytes as number[]).toString("utf8");
    if (dec.includes("\uFFFD") || [...dec].length !== 1) return seg;
    n++;
    return dec;
  });
  return { out, n };
}

const write = process.argv.includes("--write");
for (const f of process.argv.slice(2).filter((a) => !a.startsWith("--"))) {
  let s = readFileSync(f, "utf8");
  let total = 0;
  const samples = new Set<string>();
  for (let pass = 0; pass < 6; pass++) {
    const before = s;
    const r = repairOnce(s);
    if (!r.n) break;
    for (const m of before.match(RUN) ?? []) if (samples.size < 6) samples.add(m);
    s = r.out;
    total += r.n;
  }
  const left = (s.match(RUN) ?? []).length + (s.match(/\uFFFD/g) ?? []).length;
  console.log(`${f}: ${total} repairs; ${left} suspect sequences left; samples: ${[...samples].map((x) => JSON.stringify(x)).join(" ")}`);
  if (write && total) writeFileSync(f, s, "utf8");
}
