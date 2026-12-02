import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The walk's scene code loads with three, not with the 2D map: MapScreen imports Walkthrough statically.
const source = readFileSync(new URL("./Walkthrough.jsx", import.meta.url), "utf8");

describe("the walk scene loads only when 3D opens", () => {
  it("is imported with import(), never statically", () => {
    expect(source).not.toMatch(/^\s*import\s[^;]*from\s*["']\.\/walkScene\.js["']/m);
    expect(source).toMatch(/import\(\s*["']\.\/walkScene\.js["']\s*\)/);
  });
});
