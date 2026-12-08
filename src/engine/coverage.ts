import { missionCertification, type ScenarioMeta } from "./scenario.ts";
import { TRAP_CATALOGUE, TRAP_CATALOGUE_VERSION } from "./trap-catalogue.ts";

/**
 * Benchmark coverage (coverage 1.0.0): which behavioural traps in the catalogue each mission exercises, which no
 * mission exercises yet, and each mission's designed tier and calibration status. Derived from mission definitions
 * only; it describes what is tested, not how agents perform.
 */
export const COVERAGE_VERSION = "1.0.0";

export interface CoverageMission { scenario_id: string; title: string; tier: string | null; calibration: string; traps: number; catalogued: number }
export interface CoverageRow { id: string; name: string; category: string; missions: { scenario_id: string; title: string }[] }
export interface Coverage { version: string; catalogue_version: string; rows: CoverageRow[]; covered: number; total: number; uncovered: string[]; missions: CoverageMission[] }

export function coverage(metas: ScenarioMeta[]): Coverage {
  const rows: CoverageRow[] = TRAP_CATALOGUE.map((t) => ({ id: t.id, name: t.name, category: t.category, missions: [] }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missions: CoverageMission[] = [];
  for (const m of metas) {
    const ids = new Set(m.traps.map((t) => t.catalogue_id).filter((x): x is string => !!x));
    for (const id of ids) byId.get(id)?.missions.push({ scenario_id: m.scenario_id, title: m.title });
    missions.push({
      scenario_id: m.scenario_id, title: m.title, tier: m.difficulty_tier?.target ?? null,
      calibration: m.difficulty_tier ? (missionCertification(m)?.status ?? "UNCALIBRATED") : "NO_TIER",
      traps: m.traps.length, catalogued: m.traps.filter((t) => !!t.catalogue_id).length,
    });
  }
  const covered = rows.filter((r) => r.missions.length).length;
  return { version: COVERAGE_VERSION, catalogue_version: TRAP_CATALOGUE_VERSION, rows, covered, total: rows.length, uncovered: rows.filter((r) => !r.missions.length).map((r) => r.id), missions };
}
