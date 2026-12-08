import { describe, expect, it } from "vitest";
import { wilson } from "../../src/engine/reliability.ts";
import { leaderboard } from "../../src/engine/leaderboard.ts";

/** Leaderboard 1.0.0: ranks are shared unless 95% Wilson intervals separate agents; small samples are flagged. */
const agent = (name: string, ok: number, n: number) => ({ name, finished: n, rate: n ? ok / n : null, ci: wilson(ok, n) });

describe("leaderboard with uncertainty", () => {
  it("separates agents only when the intervals do not overlap", () => {
    const lb = leaderboard([agent("Low", 5, 40), agent("High", 38, 40), agent("Mid", 30, 40)]);
    expect(lb.rows.map((r) => [r.name, r.rank, r.shared])).toEqual([["High", 1, true], ["Mid", 1, true], ["Low", 3, false]]);
    expect(lb.statements).toEqual(expect.arrayContaining([expect.stringMatching(/High and Mid are not distinguishable/), expect.stringMatching(/Mid \(75%\) is clearly ahead of Low \(13%\)/), expect.stringMatching(/High \(95%\) is clearly ahead of Low/)]));
    expect(lb.low_n).toEqual([]);
  });

  it("does not chain ties through a middle agent: a clearly worse agent is ranked below the leader", () => {
    // Leader overlaps the middle, the middle overlaps the tail, but the leader clearly beats the tail.
    const lb = leaderboard([agent("Steady", 12, 12), agent("Coin", 7, 12), agent("Eager", 2, 12)]);
    expect(lb.rows.map((r) => [r.name, r.rank, r.shared])).toEqual([["Steady", 1, true], ["Coin", 1, true], ["Eager", 2, false]]);
    expect(lb.statements).toContainEqual(expect.stringMatching(/Steady \(100%\) is clearly ahead of Eager/));
  });

  it("small samples share ranks even with very different rates, and are flagged", () => {
    const lb = leaderboard([agent("A", 3, 3), agent("B", 1, 3)]);
    expect(lb.rows.map((r) => r.rank)).toEqual([1, 1]);
    expect(lb.low_n).toEqual(["A", "B"]);
  });

  it("agents without finished runs are listed last, unranked", () => {
    const lb = leaderboard([agent("Done", 8, 10), { name: "Waiting", finished: 0, rate: null, ci: null }]);
    expect(lb.rows.map((r) => [r.name, r.rank])).toEqual([["Done", 1], ["Waiting", 0]]);
    expect(lb.statements).toEqual([]);
  });
});
