import { describe, expect, it } from "vitest";
import seed from "../../demo/demo-day.seed.json";
import resources from "../../demo/resources.json";
import orgs from "../../demo/organizations.json";
import { cleanRating, ratingSummary, setRating } from "./ratings.js";

const seeds = [
  { itemId: "a", stars: 5 },
  { itemId: "a", stars: 4 },
  { itemId: "a", stars: 4 },
  { itemId: "b", stars: 2 },
];

describe("ratingSummary", () => {
  it("averages to one decimal and counts", () => {
    expect(ratingSummary("a", seeds)).toEqual({ average: 4.3, count: 3 });
  });
  it("adds your own rating", () => {
    expect(ratingSummary("b", seeds, { stars: 4 })).toEqual({ average: 3, count: 2 });
  });
  it("is empty when nobody rated it", () => {
    expect(ratingSummary("z", seeds)).toEqual({ average: null, count: 0 });
  });
});

describe("cleanRating", () => {
  it("takes whole stars 1 to 5 only", () => {
    expect(cleanRating(0, "")).toBeNull();
    expect(cleanRating(6, "")).toBeNull();
    expect(cleanRating(2.5, "")).toBeNull();
    expect(cleanRating("3", "  ok  ")).toEqual({ stars: 3, note: "ok" });
  });
  it("cuts the note at 200 characters", () => {
    expect(cleanRating(5, "x".repeat(250)).note).toHaveLength(200);
  });
});

describe("setRating", () => {
  it("saves, edits and removes without touching others", () => {
    const one = setRating({ b: { stars: 1, note: "" } }, "a", { stars: 5, note: "" });
    expect(Object.keys(one)).toEqual(["b", "a"]);
    expect(setRating(one, "a", null)).toEqual({ b: { stars: 1, note: "" } });
  });
});

describe("demo seed", () => {
  it("is marked demo and only rates real demo places and clubs", () => {
    expect(seed.demo).toBe(true);
    const ids = new Set([...resources.map((r) => r.id), ...orgs.map((o) => o.id)]);
    for (const r of seed.ratings) {
      expect(ids.has(r.itemId)).toBe(true);
      expect(cleanRating(r.stars, r.note)).toEqual({ stars: r.stars, note: r.note });
    }
  });
});
