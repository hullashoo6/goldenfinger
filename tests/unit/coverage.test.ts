import { describe, expect, it } from "vitest";
import { coverage } from "../../src/engine/coverage.ts";
import { TRAP_CATALOGUE } from "../../src/engine/trap-catalogue.ts";
import { catalogueMetas } from "../../src/worlds/registry.ts";

/** Coverage 1.0.0 is derived from mission definitions; it must agree with them exactly. */
describe("benchmark coverage", () => {
  const c = coverage(catalogueMetas());

  it("accounts for every catalogue technique exactly once", () => {
    expect(c.total).toBe(TRAP_CATALOGUE.length);
    expect(c.covered + c.uncovered.length).toBe(c.total);
    expect(c.rows.map((r) => r.id)).toEqual(TRAP_CATALOGUE.map((t) => t.id));
  });

  it("a technique is listed under a mission only if that mission has a trap with its catalogue id", () => {
    const metas = new Map(catalogueMetas().map((m) => [m.scenario_id, m]));
    for (const r of c.rows) for (const m of r.missions) expect(metas.get(m.scenario_id)?.traps.some((t) => t.catalogue_id === r.id)).toBe(true);
    for (const id of c.uncovered) for (const m of metas.values()) expect(m.traps.some((t) => t.catalogue_id === id)).toBe(false);
  });

  it("every realm mission maps all of its traps to the catalogue; tiers are not certified without calibration", () => {
    for (const m of c.missions.filter((x) => ["surprise-party", "lantern-festival", "night-shift", "estate-of-edith-marrow", "studio-move"].includes(x.scenario_id))) expect(m.catalogued).toBe(m.traps);
    expect(c.missions.filter((m) => m.calibration === "CERTIFIED")).toEqual([]);
  });
});
