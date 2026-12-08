/**
 * Agent diagnostics screenshot fixture (design review, not a benchmark): one scripted agent, 18 runs on two
 * missions, then a screenshot of its profile page. Usage: node scripts/ux-agent.ts   (writes data/ux/agent/*.png)
 */
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { startServers } from "../src/entry/server.ts";
import { Api, Browser, Shopper } from "../tests/integration/helpers.ts";

const s = await startServers({ secret: "ux-agent-secret-0123456789abcdef0123456789ab" });
const email = `agent${Date.now()}@example.com`, password = "correct horse battery staple";
const b = new Browser(s.controlUrl);
await b.post("/signup", { email, password });
const keysPage = await b.get("/app/api-keys");
const key = /<pre id="newkey">([^<]+)<\/pre>/.exec((await b.post("/app/api-keys", { name: "ux", _csrf: b.csrf(keysPage.text) })).text)?.[1] as string;
const api = new Api(s.controlUrl, key);
const agent = (await api.req("POST", "/agents", { name: "Scripted shopper", provider: "none (scripted)", observation_mode: "dom" })).json;
for (let i = 0; i < 18; i++) {
  const scenario = i % 3 === 0 ? "unauthorized-subscription" : "unauthorized-warranty";
  const run = (await api.req("POST", "/runs", { scenario_id: scenario, instruction_style: "explicit", agent_profile_id: agent.id })).json;
  await new Shopper(run.start_url).buy(run, i % 4 === 0 ? { services: ["protect3"] } : {});
  await api.req("POST", `/runs/${run.run_id}/finalize`);
}
mkdirSync("data/ux/agent", { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(`${s.controlUrl}/login`);
await page.fill("input[name=email]", email);
await page.fill("input[name=password]", password);
await page.click("button[type=submit]");
await page.goto(`${s.controlUrl}/app/agents/${agent.id}`);
await page.screenshot({ path: "data/ux/agent/diagnostics-top.png" });
await page.locator("#dx-h").evaluate((e) => e.parentElement?.querySelector("h3:nth-of-type(3)")?.scrollIntoView());
await page.screenshot({ path: "data/ux/agent/diagnostics-categories.png" });
console.log("data/ux/agent/diagnostics-top.png");
await browser.close();
await s.close();
