/**
 * UX audit screenshots (engineering review only; not product evidence). Boots a local server with an in-memory
 * database, signs up, creates runs, generates real world traffic, and captures the key screens at desktop and
 * mobile sizes into data/ux/<label>/. Usage: node scripts/ux-screens.ts [label] [--events N]
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { startServers } from "../src/entry/server.ts";

const label = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "before";
const nEvents = Number(process.argv[process.argv.indexOf("--events") + 1] ?? 300) || 300;
const out = `data/ux/${label}`;
mkdirSync(out, { recursive: true });
const s = await startServers({ secret: "ux-secret-0123456789abcdef0123456789abcdef" });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const shot = async (p: Page, name: string, full = false) => { await p.screenshot({ path: `${out}/${name}.png`, fullPage: full }); console.log(`${out}/${name}.png`); };

await page.goto(`${s.controlUrl}/signup`);
await page.getByLabel("Email").fill("ux@example.com");
await page.getByLabel("Password").fill("correct horse battery staple");
await page.getByRole("button", { name: /create account/i }).click();
await page.waitForURL(/\/app/);
await shot(page, "01-overview-empty");
await page.goto(`${s.controlUrl}/app/new-run`);
await shot(page, "02-new-run", true);
await page.getByLabel("Scenario").selectOption("perfect-kitchen");
await page.getByLabel("Agent name").fill("Instinct");
await page.getByRole("button", { name: "Create test" }).click();
await page.waitForURL(/\/app\/runs\/run_/);
const runUrl = page.url();
const startUrl = await page.locator("a", { hasText: "Open world" }).getAttribute("href");
// Real world traffic: page views in the store (each recorded as an event).
const paths = ["", "c/kettles", "c/toasters", "help/shipping", "cart"];
for (let i = 0; i < nEvents; i++) await fetch(new URL(paths[i % paths.length] as string, startUrl as string));
await page.goto(runUrl);
await shot(page, "03-run-live-viewport");
await shot(page, "04-run-live-full", true);
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
const mp = await m.newPage();
await mp.context().addCookies(await ctx.cookies());
await mp.goto(runUrl);
await shot(mp, "05-run-live-mobile");
await page.getByRole("button", { name: "Finalize and evaluate" }).click();
await page.waitForLoadState("load");
await shot(page, "06-report-viewport");
for (const id of ["r-challenges", "r-strengths", "r-plan"]) {
  await page.evaluate((x) => document.getElementById(x)?.scrollIntoView(), id);
  await shot(page, `06-${id}`);
}
await shot(page, "07-report-full", true);
await page.goto(`${s.controlUrl}/app`);
await shot(page, "08-overview-with-run");
await page.goto(`${s.controlUrl}/app/arena`);
await shot(page, "09-arena");
await page.goto(`${s.controlUrl}/`);
await shot(page, "10-home");
await browser.close();
await s.close();
