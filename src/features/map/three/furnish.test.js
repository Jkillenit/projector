import { describe, expect, it } from "vitest";
import { furnish, kindOf } from "./furnish.js";
import { inRing } from "./extrude.js";
import demoHall from "../../../demo/indoor/demo-hall.indoor.json";

const room = (id) => demoHall.floors.flatMap((f) => f.rooms).find((r) => r.id === id);

describe("furnish", () => {
  it("classroom desks face the wall away from the door", () => {
    const desks = furnish({ ...room("216"), kind: "classroom" }).filter((i) => i.type === "desk");
    expect(desks.length).toBeGreaterThan(6);
    for (const d of desks) expect(Math.sin(d.heading)).toBeCloseTo(1); // +y, toward y = 24
  });

  it("puts nothing outside the room or in the doorway", () => {
    const l = { id: "L1", kind: "classroom", outline: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]], door: [2, 10] };
    const items = furnish(l);
    expect(items.length).toBeGreaterThan(0);
    for (const { at } of items) {
      expect(inRing(at, l.outline)).toBe(true);
      expect(Math.hypot(at[0] - 2, at[1] - 10)).toBeGreaterThan(1.2);
    }
  });

  it("a restroom gets sinks and storage gets nothing", () => {
    expect(furnish({ ...room("105"), kind: "restroom" }).every((i) => i.type === "sink")).toBe(true);
    expect(furnish({ ...room("105"), kind: "storage" })).toEqual([]);
  });
});

describe("kindOf", () => {
  it("uses the kind when given", () => {
    expect(kindOf({ kind: "lab", outline: [[0, 0], [2, 0], [2, 2]] })).toBe("lab");
  });

  it("defaults by size", () => {
    expect(kindOf({ outline: [[0, 0], [6, 0], [6, 4], [0, 4]] })).toBe("office");
    expect(kindOf({ outline: [[0, 0], [14, 0], [14, 10], [0, 10]] })).toBe("classroom");
  });
});
