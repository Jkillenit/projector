import { describe, expect, it } from "vitest";
import { viewFrom, VIEWS } from "./walkView.js";

describe("viewFrom", () => {
  it("knows the three views", () => {
    expect(VIEWS).toEqual(["follow", "building", "steps"]);
  });
  it("uses the saved view", () => {
    expect(viewFrom("building", false)).toBe("building");
    expect(viewFrom("steps", false)).toBe("steps");
  });
  it("carries over the old Steps only choice", () => {
    expect(viewFrom(null, true)).toBe("steps");
  });
  it("starts in Follow when nothing is saved or the saved value is bad", () => {
    expect(viewFrom(null, false)).toBe("follow");
    expect(viewFrom("sideways", false)).toBe("follow");
    expect(viewFrom(undefined, undefined)).toBe("follow");
  });
});
