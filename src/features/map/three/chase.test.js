import { describe, expect, it } from "vitest";
import { blocking, chasePose, CHASE } from "./chase.js";

describe("chasePose", () => {
  it("sits behind and above the walker, looking past it", () => {
    expect(CHASE).toEqual({ back: 6, up: 7, ahead: 2 });
    const { position, target } = chasePose({ at: [0, 0, 0], heading: 0 });
    expect(position[0]).toBeCloseTo(-6);
    expect(position[1]).toBeCloseTo(7);
    expect(position[2]).toBeCloseTo(0);
    expect(target[0]).toBeCloseTo(2);
    expect(target[1]).toBeCloseTo(1.2);
  });

  it("turns with the walker and rises with the floor", () => {
    const { position, target } = chasePose({ at: [10, 4, 0], heading: Math.PI / 2 });
    expect(position[0]).toBeCloseTo(10);
    expect(position[1]).toBeCloseTo(11);
    expect(position[2]).toBeCloseTo(-6);
    expect(target[2]).toBeCloseTo(2);
  });
});

describe("blocking", () => {
  const camera = [-6, 7, 0];
  const walker = [0, 0, 0];
  it("finds a wall between camera and walker", () => {
    expect(blocking([{ a: [-3, -5], b: [-3, 5] }], camera, walker)).toEqual(new Set([0]));
  });
  it("skips a wall beside the path", () => {
    expect(blocking([{ a: [-5, 2], b: [0, 2] }], camera, walker)).toEqual(new Set());
  });
});

describe("chasePose zoom", () => {
  it("keeps the angle and scales the distance", () => {
    const { position, target } = chasePose({ at: [0, 0, 0], heading: 0 }, CHASE, 2);
    expect(position[0]).toBeCloseTo(-12);
    expect(position[1]).toBeCloseTo(14);
    expect(target[0]).toBeCloseTo(2);
  });
});
