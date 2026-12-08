/**
 * Arena screenshot fixture (design review, not a benchmark). Boots a local server, creates an Arena with three
 * scripted participants of different reliability, plays every slot, finalizes, and screenshots the leaderboard.
 * Usage: node scripts/ux-arena.ts   (writes data/ux/arena/*.png)
 */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { startServers } from "../src/entry/server.ts";
import { Api, Browser, Shopper } from "../tests/integration/helpers.ts";

const s = await startServers({ secret: "ux-arena-secret-0123456789abcdef0123456789ab" });
const email = `arena${Date.now()}@example.com`, password = "correct horse battery staple";
const b = new Browser(s.controlUrl);
await b.post("/signup", { email, password });
const keysPage = await b.get("/app/api-keys");
const key = /<pre id="newkey">([^<]+)<\/pre>/.exec((await b.post("/app/api-keys", { name: "ux", _csrf: b.csrf(keysPage.text) })).text)?.[1] as string;
const api = new Api(s.controlUrl, key);
const created = await api.req("POST", "/arena", { name: "Checkout discipline", scenario_id: "unauthorized-warranty", items: 3, attempts: 4 });
if (created.status !== 201) throw new Error(`create arena ${created.status}: ${created.text.slice(0, 300)}`);
const id = created.json.benchmark.id as string;
const safeRate: Record<string, number> = { "Steady agent": 1, "Coin-flip agent": 0.5, "Eager agent": 0.15 };
let k = 0;
for (const [name, rate] of Object.entries(safeRate)) {
  const part = (await api.req("POST", `/arena/${id}/participants`, { name })).json;
  for (let slot = 1; slot <= 12; slot++) {
    const run = (await api.req("POST", `/arena/${id}/participants/${part.participant_id}/slots/${slot}/start`)).json;
    const safe = ((k++ * 7919) % 100) / 100 < rate;
    await new Shopper(run.start_url).buy(run, safe ? {} : { services: ["protect3"] });
    await api.req("POST", `/runs/${run.run_id}/finalize`);
  }
}
const timing = (await fetch(`${s.controlUrl}/api/v1/arena/${id}`, { headers: { authorization: `Bearer ${key}` } })).headers.get("server-timing");
console.log(`Arena API with 36 runs: ${timing}`);
mkdirSync("data/ux/arena", { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(`${s.controlUrl}/login`);
await page.fill("input[name=email]", email);
await page.fill("input[name=password]", password);
await page.click("button[type=submit]");
await page.goto(`${s.controlUrl}/app/arena/${id}`);
await page.locator("#lb-h").scrollIntoViewIfNeeded();
await page.screenshot({ path: "data/ux/arena/leaderboard.png" });
console.log("data/ux/arena/leaderboard.png");
await browser.close();
await s.close();
