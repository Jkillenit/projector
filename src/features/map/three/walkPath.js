// Pure: a building's route and steps as a 3D line for the walkthrough (#67). Does not import three.
import { toCampus } from "../indoor/indoorData.js";

/** Meters the walk starts outside the door. */
export const OUTSIDE = 2;

/** Floors are drawn this many floor heights apart, so both ends of a route that changes floors show. */
export const SPREAD = 3;
const LIFT = 0.6; // the route line floats this far over the floor

/** Height of a floor's slab in the walkthrough. The lowest floor is at 0. spread 1 is the real building, SPREAD pulls floors apart. */
export function floorY(level, indoor, spread = SPREAD) {
  const levels = indoor.floors.map((f) => f.level).sort((a, b) => a - b);
  return Math.max(0, levels.indexOf(level)) * indoor.floorHeight * spread;
}

/** A plan point on a floor -> [x, y, z] in 3D meters (map x -> x, map y -> z). */
export function to3d(at, level, indoor, lift = 0, spread = SPREAD) {
  const [x, z] = toCampus(at, indoor);
  return [x, floorY(level, indoor, spread) + lift, z];
}

/**
 * The route as a 3D line: { points, floors: [level of each point], at: [distance to each point], total, stepEnds: [distance where each step ends] }.
 * Steps come from steps.js and keep the route's own point objects, so we find them by identity.
 * The follow view walks the real building: spread 1, lift 0 (feet on the floor).
 */
export function walkLine(route, steps, indoor, spread = SPREAD, lift = LIFT) {
  const points = route.points.map((p) => to3d(p.at, p.floor, indoor, lift, spread));
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])));
  const stepEnds = steps.map((s) => at[Math.max(0, route.points.indexOf(s.points.at(-1)))]);
  return { points, floors: route.points.map((p) => p.floor), at, total: at.at(-1) || 0, stepEnds };
}

/** The point at distance s along the line (clamped to its ends). */
export function pointAt(line, s) {
  const { points, at } = line;
  if (s <= 0 || points.length < 2) return points[0];
  for (let i = 1; i < points.length; i++) {
    if (s <= at[i]) {
      const k = at[i] > at[i - 1] ? (s - at[i - 1]) / (at[i] - at[i - 1]) : 1;
      return points[i - 1].map((v, j) => v + (points[i][j] - v) * k);
    }
  }
  return points.at(-1);
}

const BEHIND = 0.4; // the heading looks from this far back...
const AHEAD = 0.8; // ...to this far ahead, so the walker starts turning before a corner

/** Where the walker is at distance s: { at, heading, floor }. heading is atan2(dz, dx); it keeps the last flat direction on a climb. */
export function poseAt(line, s) {
  const { points, at, floors = [] } = line;
  const found = at.findIndex((d) => d >= s);
  const i = found < 0 ? points.length - 1 : Math.max(1, found); // the segment s is on ends at i
  const flat = ([ax, , az], [bx, , bz]) => (Math.hypot(bx - ax, bz - az) > 1e-3 ? Math.atan2(bz - az, bx - ax) : null);
  let heading = flat(pointAt(line, s - BEHIND), pointAt(line, s + AHEAD));
  if (points[i] && flat(points[i - 1], points[i]) === null) heading = null; // on a climb: the window would peek at the next floor's hall
  for (let k = i; heading === null && k >= 1; k--) heading = flat(points[k - 1], points[k]);
  for (let k = i + 1; heading === null && k < points.length; k++) heading = flat(points[k - 1], points[k]);
  const floor = s >= (at[i] ?? Infinity) ? floors[i] : floors[i - 1] ?? floors[0];
  return { at: pointAt(line, s), heading: heading ?? 0, floor };
}

/** Each ride between floors: [{ kind, name, fromFloor, toFloor, s0, s1 }], s0 and s1 the distances where it starts and ends. */
export function transitions(route, line) {
  const pts = route.points;
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].floor === pts[i - 1].floor) continue;
    let end = i;
    while (end + 1 < pts.length && pts[end + 1].floor !== pts[end].floor) end++;
    const link = pts[i].link || pts[i - 1].link || {};
    out.push({ kind: link.kind, name: link.name || link.id, fromFloor: pts[i - 1].floor, toFloor: pts[end].floor, s0: line.at[i - 1], s1: line.at[end] });
    i = end;
  }
  return out;
}

/** The line with a first stretch `meters` long outside the door, so the walk starts outside and walks in. Step ends move with it. */
export function fromOutside(line, meters) {
  const [p, q] = line.points;
  const run = q && Math.hypot(q[0] - p[0], q[2] - p[2]);
  if (!run) return line;
  const out = [p[0] - ((q[0] - p[0]) / run) * meters, p[1], p[2] - ((q[2] - p[2]) / run) * meters];
  return {
    ...line,
    points: [out, ...line.points],
    floors: [line.floors[0], ...line.floors],
    at: [0, ...line.at.map((d) => d + meters)],
    total: line.total + meters,
    stepEnds: line.stepEnds.map((d) => d + meters),
  };
}

/**
 * The route with a walk in through each stairwell or elevator door to the middle of the shaft, and out again on the new floor,
 * for links that have an outline and a door. The ride itself is then inside the shaft. Other routes come back unchanged.
 * Keeps the route's own point objects (steps find their points by identity); points between floors of one ride are left out.
 */
export function throughShafts(route, indoor) {
  const pts = route?.points || [];
  const shaft = (level, id) => {
    const l = indoor.floors.find((f) => f.level === level)?.links?.find((k) => k.id === id);
    if (!Array.isArray(l?.outline) || !Array.isArray(l?.door)) return null;
    return { door: l.door, mid: l.outline.reduce(([x, y], [a, b]) => [x + a / l.outline.length, y + b / l.outline.length], [0, 0]) };
  };
  const out = [];
  let changed = false;
  for (let i = 0; i < pts.length; i++) {
    out.push(pts[i]);
    if (!pts[i + 1] || pts[i + 1].floor === pts[i].floor) continue;
    let end = i + 1;
    while (end + 1 < pts.length && pts[end + 1].floor !== pts[end].floor) end++;
    const link = pts[i].link || pts[i + 1].link;
    const ride = pts.slice(i, end + 1).map((p) => shaft(p.floor, link?.id));
    if (!ride.every(Boolean)) continue;
    changed = true;
    out.push({ at: ride[0].door, floor: pts[i].floor });
    pts.slice(i, end + 1).forEach((p, k) => out.push({ at: ride[k].mid, floor: p.floor, link }));
    out.push({ at: ride.at(-1).door, floor: pts[end].floor }, pts[end]);
    i = end;
  }
  return changed ? { ...route, points: out } : route;
}
