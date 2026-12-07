import { describe, expect, it } from "vitest";
import { createControlApp } from "../../src/apps/control.ts";
import { openapi } from "../../src/apps/openapi.ts";

/** Every public API route the control app registers is declared in the OpenAPI description, and vice versa. */
describe("OpenAPI contract", () => {
  const routes = createControlApp().routes
    .filter((r) => r.path.startsWith("/api/v1/") && r.method !== "ALL" && !r.path.endsWith("*") && r.path !== "/api/v1/openapi.json")
    .map((r) => `${r.method.toLowerCase()} ${r.path.replace(/:([a-z]+)/g, "{$1}")}`);
  const spec = openapi("https://example.test") as { paths: Record<string, Record<string, unknown>> };
  const declared = Object.entries(spec.paths).flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m} ${path}`));

  it("has routes to check", () => expect(routes.length).toBeGreaterThan(20));
  it("declares every registered API route", () => expect([...new Set(routes)].filter((r) => !declared.includes(r))).toEqual([]));
  it("declares no route the app does not serve", () => expect(declared.filter((d) => !routes.includes(d))).toEqual([]));
});
