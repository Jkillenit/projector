import { describe, expect, it } from "vitest";
import { DOOR, wallRuns } from "./walls.js";
import demoHall from "../../../demo/indoor/demo-hall.indoor.json";

const floor1 = demoHall.floors[0];
const runs = wallRuns(floor1);
// Runs lying on the line x = k (or y = k), as [from, to] along the other axis.
const onX = (k) => runs.filter((r) => r.a[0] === k && r.b[0] === k).map((r) => [Math.min(r.a[1], r.b[1]), Math.max(r.a[1], r.b[1])]);
const onY = (k) => runs.filter((r) => r.a[1] === k && r.b[1] === k).map((r) => ({ span: [Math.min(r.a[0], r.b[0]), Math.max(r.a[0], r.b[0])], kind: r.kind }));
const covers = (spans, lo, hi) => spans.some(([a, b]) => a <= lo + 1e-9 && b >= hi - 1e-9);

describe("wallRuns", () => {
  it("two rooms sharing a wall give one run there", () => {
    const here = onX(18).filter(([a, b]) => a >= 14 && b <= 24);
    expect(here).toEqual([[14, 24]]);
  });

  it("a room edge on the outline is outer, not doubled", () => {
    const top = onY(0).filter(({ span: [a, b] }) => a < 20 && b > 6);
    expect(top).toHaveLength(1);
    expect(top[0].kind).toBe("outer");
    expect(covers([top[0].span], 6, 20)).toBe(true);
  });

  it("a room door cuts a 1 m gap", () => {
    expect(DOOR.room).toBe(1);
    const spans = onY(10).map((r) => r.span).filter(([a, b]) => a >= 6 && b <= 20);
    expect(spans).toContainEqual([6, 12.5]);
    expect(spans).toContainEqual([13.5, 20]);
    expect(spans.some(([a, b]) => a < 13.5 && b > 12.5)).toBe(false);
  });

  it("an entrance cuts a 1.8 m gap in the outer wall", () => {
    expect(DOOR.entrance).toBe(1.8);
    const spans = onY(0).map((r) => r.span);
    expect(spans.some(([a, b]) => a < 24.9 && b > 23.1)).toBe(false);
    expect(covers(spans, 20, 23.1)).toBe(true);
  });

  it("links without an outline still work", () => {
    const bare = { ...floor1, links: floor1.links.map(({ outline, door, ...l }) => l) };
    expect(() => wallRuns(bare)).not.toThrow();
    expect(wallRuns(bare).length).toBeGreaterThan(0);
  });
});
