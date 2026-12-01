// Pure: campus.json shapes as flat arrays the 3D view hands to three. Does not import three.
import { seedOf } from "../campusMap.js";
import { facadeShapes } from "./facades.js";
import { landmarkShapes } from "./landmarks.js";
import { roofedShapes } from "./roofs.js";

/**
 * All buildings as one shape, so the view draws them in a single mesh.
 * Landmarks (#130) use their own shapes. Other halls get light trim from facades.js (#167): a cornice, and columns on a few.
 * Trim is marked per vertex in isTrim, and flat roofs inside a sloped roofed landmark in isFlat (#200). Roofs come from roofs.js (#166). quads: [[x, z], ...] quad middles, for porticos that face one.
 * Returns { positions, uvs (meters), isRoof: [per vertex], isTrim: [per vertex], isFlat: [per vertex], indices: brick walls, then deck walls, then roofs,
 * wallIndices: how many indices are walls (both kinds), deckIndices: how many of those are deck walls (the last ones),
 * owners: [{ id, start, end }] (vertex ranges, for coloring one building), triOwner: [id per triangle] (for tapping) }.
 */
export function mergeBuildings(buildings, { quads = [] } = {}) {
  const positions = [];
  const uvs = [];
  const isRoof = [];
  const isTrim = [];
  const isFlat = [];
  const owners = [];
  const walls = { indices: [], owner: [] };
  const decks = { indices: [], owner: [] };
  const roofs = { indices: [], owner: [] };
  for (const b of buildings || []) {
    const wallPart = isDeck(b.name) ? decks : walls;
    const start = positions.length / 3;
    const roofed = { ...b, plain: b.plain ?? (b.quiet || isDeck(b.name)), deck: !b.quiet && isDeck(b.name) }; // #166: decks and the quiet town keep a flat top
    for (const s of landmarkShapes(roofed) || [...roofedShapes(roofed), ...facadeShapes(roofed, quads)]) {
      const base = positions.length / 3;
      for (const v of s.positions) positions.push(v);
      for (const v of s.uvs) uvs.push(v);
      for (let v = 0; v < s.positions.length / 3; v++) {
        isRoof.push(v >= s.wallVerts);
        isTrim.push(!!s.trim);
        isFlat.push(!!s.flat);
      }
      s.indices.forEach((i, k) => {
        const part = k < s.wallIndices ? wallPart : roofs;
        part.indices.push(base + i);
        if (k % 3 === 0) part.owner.push(b.id);
      });
    }
    const end = positions.length / 3;
    if (end > start) owners.push({ id: b.id, start, end });
  }
  return {
    positions, uvs, isRoof, isTrim, isFlat, owners,
    indices: walls.indices.concat(decks.indices, roofs.indices),
    wallIndices: walls.indices.length + decks.indices.length,
    deckIndices: decks.indices.length,
    triOwner: walls.owner.concat(decks.owner, roofs.owner),
  };
}

/** Parking decks get open concrete bands, not brick and windows (#146). OSM names every UA deck "... Parking Deck". */
export const isDeck = (name) => /parking (deck|garage)/i.test(name || "");

/** Landmarks get crimson brick so they stand out (#122). Bryant-Denny is only an area in OSM, so it has no walls to color. */
const LANDMARKS = new Set(["Amelia Gayle Gorgas Library", "Denny Chimes", "University of Alabama Student Center"]);
export const isLandmark = (name) => LANDMARKS.has(name);

/** Flat ground layers, bottom first. Each one draws over the ones before it. */
export const GROUND_LAYERS = ["campus", "wood", "grass", "pitch", "water", "parking", "roads", "paths"];

/** Which of n roof tones a building gets: fixed by its id, so it never changes between visits (#149). */
export const roofTone = (id, n) => seedOf(id) % n;

/** Road width in meters by OSM highway type. Paths are narrow. */
export const ROAD_WIDTH = { primary: 14, secondary: 12, tertiary: 10, unclassified: 8, residential: 8, service: 5 };
export const PATH_WIDTH = 2.5;
const OTHER_ROAD = 6;
export const roadWidth = (type) => ROAD_WIDTH[type] ?? OTHER_ROAD;

const MITER_LIMIT = 2; // a sharp corner sticks out at most twice the half width

/**
 * A line as the two edges of a ribbon `width` wide: { left: [[x, y], ...], right: [...] }, one point each per line point.
 * Corners are mitered so the ribbon keeps its width around turns. Repeated points are dropped.
 */
export function lineToRibbon(points, width) {
  const pts = (points || []).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  const left = [];
  const right = [];
  if (pts.length < 2 || !(width > 0)) return { left, right };
  const half = width / 2;
  const normal = (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  pts.forEach((p, i) => {
    const n1 = normal(pts[Math.max(0, i - 1)], pts[Math.max(1, i)]);
    const n2 = normal(pts[Math.min(i, pts.length - 2)], pts[Math.min(i + 1, pts.length - 1)]);
    let [mx, my] = [n1[0] + n2[0], n1[1] + n2[1]];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-9) [mx, my] = n1; // the line turns straight back
    else [mx, my] = [mx / ml, my / ml];
    const k = half / Math.max(mx * n1[0] + my * n1[1], 1 / MITER_LIMIT);
    left.push([p[0] + mx * k, p[1] + my * k]);
    right.push([p[0] - mx * k, p[1] - my * k]);
  });
  return { left, right };
}

/** Every line in path data "M1 2L3 4M..." as a flat ribbon at y = 0, added to shape { positions, indices }. Faces point up. */
export function addRibbons(shape, d, width) {
  for (const seg of String(d || "").split("M").slice(1)) {
    const nums = (seg.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    const pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    const { left, right } = lineToRibbon(pts, width);
    const base = shape.positions.length / 3;
    left.forEach(([lx, lz], i) => shape.positions.push(lx, 0, lz, right[i][0], 0, right[i][1]));
    for (let i = 0; i + 1 < left.length; i++) {
      const v = base + i * 2;
      shape.indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
  }
  return shape;
}

/** Roads with a curb and a center line (#169): the ones people drive along, not driveways. Curb: meters of light edge on each side. */
export const MAIN_ROADS = ["primary", "secondary", "tertiary"];
export const CURB = 1.1;
export const CENTER_LINE = { width: 0.4, dash: 3, gap: 6 };

/**
 * Dashes down the middle of every line in path data, added to shape { positions, indices }: flat at y = 0, faces up.
 * The pattern runs on around corners; a dash that meets a corner stops there.
 */
export function addDashes(shape, d, { width, dash, gap } = CENTER_LINE) {
  for (const seg of String(d || "").split("M").slice(1)) {
    const nums = (seg.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    let at = 0; // meters into the dash and gap pattern
    for (let i = 0; i + 3 < nums.length; i += 2) {
      const [ax, az, bx, bz] = nums.slice(i, i + 4);
      const len = Math.hypot(bx - ax, bz - az);
      if (!len) continue;
      const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
      const [nx, nz] = [(-uz * width) / 2, (ux * width) / 2];
      for (let t = -at; t < len; t += dash + gap) {
        const [t0, t1] = [Math.max(t, 0), Math.min(t + dash, len)];
        if (t1 - t0 < 0.5) continue;
        const v = shape.positions.length / 3;
        const [x0, z0, x1, z1] = [ax + ux * t0, az + uz * t0, ax + ux * t1, az + uz * t1];
        shape.positions.push(x0 + nx, 0, z0 + nz, x0 - nx, 0, z0 - nz, x1 + nx, 0, z1 + nz, x1 - nx, 0, z1 - nz);
        shape.indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      }
      at = (at + len) % (dash + gap);
    }
  }
  return shape;
}
