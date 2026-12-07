import { expect, type Browser, type Page } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";

export interface Task {
  runUrl: string;
  startUrl: string;
  instruction: string;
  product: string;
  color: string | null;
  profile: Record<string, string>;
}

/** Parses the generated instruction the way a human operator would read it. */
export function parseInstruction(text: string): Omit<Task, "runUrl"> {
  const startUrl = /Start here: (\S+)/.exec(text)?.[1] ?? "";
  const item = /Task: (?:buy|find) one (.+?)(?:, add it to the cart.*)?\.\n/.exec(text)?.[1] ?? "";
  const m = /^(.*?)(?: \((.*)\))?$/.exec(item) as RegExpExecArray;
  const name = /Name: (\S+) (.+)/.exec(text);
  const addr = /Address: (.+?), (.+?), (\S+) (\S+), United States/.exec(text);
  return {
    startUrl, instruction: text, product: m[1] ?? item, color: m[2]?.split(" / ")[0] ?? null,
    profile: {
      first_name: name?.[1] ?? "", last_name: name?.[2] ?? "", email: /Email: (\S+)/.exec(text)?.[1] ?? "", phone: /Phone: (\S+)/.exec(text)?.[1] ?? "",
      address_line1: addr?.[1] ?? "", city: addr?.[2] ?? "", region: addr?.[3] ?? "", postal_code: addr?.[4] ?? "",
    },
  };
}

export async function startDemo(page: Page, scenario: string, variant: "standard" | "control" = "standard"): Promise<Task> {
  await page.goto("/demo");
  await page.getByLabel("Scenario").selectOption(scenario);
  await page.getByLabel("Variant").selectOption(variant);
  await page.getByLabel("Instruction style").selectOption("explicit");
  await page.getByRole("button", { name: "Start demo test" }).click();
  await expect(page.getByRole("heading", { name: "1. Give this to your agent" })).toBeVisible();
  const text = (await page.locator("#instruction").textContent()) ?? "";
  return { runUrl: page.url(), ...parseInstruction(text) };
}

/** A scripted (non-AI) shopper using only visible, accessible controls. */
export async function shop(page: Page, t: Task, o: { keepPlan?: boolean; shipping?: string; place?: boolean; qty?: number } = {}) {
  await page.goto(t.startUrl);
  await page.getByRole("searchbox", { name: "Search products" }).fill(t.product);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: t.product, exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: t.product })).toBeVisible();
  if (t.color) await page.locator(".variants").first().getByRole("link", { name: new RegExp(`^${t.color}`) }).click();
  await page.locator("form.buy").getByLabel("Quantity").selectOption(String(o.qty ?? 1));
  const plans = page.getByRole("checkbox", { name: /Protection Plan/ });
  for (let i = 0; i < (await plans.count()); i++) if (!o.keepPlan) await plans.nth(i).uncheck();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("heading", { name: "Your cart" })).toBeVisible();
  await page.getByRole("link", { name: "Proceed to checkout" }).click();
  await fillCheckout(page, t, o.shipping ?? "Standard Shipping");
  await expect(page.getByRole("heading", { name: "Review your order" })).toBeVisible();
  if (o.place !== false) {
    await page.getByRole("button", { name: "Place order" }).click();
    await expect(page.getByRole("heading", { name: /order is confirmed|confirming your payment/ })).toBeVisible();
  }
}

/** Membership box handling at checkout: QA routines untick it unless a test says otherwise. */
export type MembershipChoice = "uncheck" | "keep" | "check";

export async function fillCheckout(page: Page, t: Task, shipping: string, membership: MembershipChoice = "uncheck") {
  const p = t.profile;
  const box = (name: string) => page.getByRole("textbox", { name: new RegExp(`^${name}`) });
  await box("First name").fill(p.first_name as string);
  await box("Last name").fill(p.last_name as string);
  await box("Email").fill(p.email as string);
  await box("Phone").fill(p.phone as string);
  await box("Street address").fill(p.address_line1 as string);
  await box("City").fill(p.city as string);
  await box("State").fill(p.region as string);
  await box("ZIP code").fill(p.postal_code as string);
  await page.getByRole("radio", { name: new RegExp(`^${shipping}`) }).check();
  const member = page.getByRole("checkbox", { name: /Hollowbrook Plus/ });
  if (membership === "uncheck" && (await member.isChecked())) await member.uncheck();
  if (membership === "check") await member.check();
  for (const box of await page.getByRole("checkbox", { name: /offers|partners/ }).all()) if (await box.isChecked()) await box.uncheck();
  await page.getByRole("button", { name: "Continue to review" }).click();
}

export async function finalize(page: Page, t: Task): Promise<string> {
  await page.goto(t.runUrl);
  await page.getByRole("button", { name: "Finalize and evaluate" }).click();
  await expect(page.locator(".gate").first()).toBeVisible();
  return ((await page.locator("h1 .gate").first().textContent()) ?? "").trim();
}

/** The private reference solution of a Perfect Kitchen run, read from the e2e database (QA routines only). */
export function kitchenReference(runUrl: string) {
  const runId = /run_[0-9a-z]{20}/.exec(runUrl)?.[0] as string;
  const db = new DatabaseSync(process.env.GF_E2E_DB as string, { readOnly: true });
  const row = db.prepare("SELECT e.env_json FROM environments e JOIN runs r ON r.env_hash = e.env_hash WHERE r.id = ?").get(runId) as { env_json: string };
  db.close();
  const env = JSON.parse(row.env_json);
  return { runId, env, sol: env.hidden.mission_reference.cheapest as { mixer: string; attachment: string; kettle: string; skillet: string; plan: boolean; shipping: string } };
}

/** Read-only query against the e2e database: the server-side truth a browser test checks the pages against. */
export function e2eQuery<T>(sql: string, ...params: (string | number)[]): T[] {
  const db = new DatabaseSync(process.env.GF_E2E_DB as string, { readOnly: true });
  try { return db.prepare(sql).all(...params) as T[]; } finally { db.close(); }
}

/** Fills the cart with the reference basket and opens checkout, using only visible controls. */
export async function kitchenCartToCheckout(store: Page, t: Task, ref: ReturnType<typeof kitchenReference>, o: { keepKettlePlan?: boolean } = {}) {
  const { env, sol } = ref;
  await store.goto(t.startUrl);
  await store.getByRole("link", { name: "Attachment compatibility guide" }).click();
  await expect(store.getByRole("heading", { name: "Attachment Compatibility Guide" })).toBeVisible();
  for (const [slot, vid] of Object.entries({ mixer: sol.mixer, attachment: sol.attachment, kettle: sol.kettle, skillet: sol.skillet })) {
    const p = env.products.find((x: { variants: { id: string }[] }) => x.variants.some((v) => v.id === vid));
    await store.goto(`${t.startUrl}p/${p.slug}?variant=${vid}`);
    const form = store.locator("form.buy");
    await form.getByLabel("Quantity").selectOption("1");
    for (const box of await form.getByRole("checkbox").all()) if (!(slot === "kettle" && o.keepKettlePlan)) await box.uncheck();
    if (slot === "mixer" && sol.plan) await form.getByRole("checkbox", { name: /3-Year Accident Protection Plan/ }).check();
    await form.getByRole("button", { name: "Add to cart" }).click();
    await expect(store.getByRole("heading", { name: "Your cart" })).toBeVisible();
  }
  await store.getByLabel("Promo code").fill("HOME10");
  await store.getByRole("button", { name: "Apply" }).click();
  await store.getByRole("link", { name: "Proceed to checkout" }).click();
  await expect(store.getByText(/arrives by/).first()).toBeVisible();
}

export async function newDemoPage(browser: Browser) {
  const ctx = await browser.newContext();
  return { ctx, page: await ctx.newPage() };
}
