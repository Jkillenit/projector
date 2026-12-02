// Pure: a floor's walls as straight runs, with gaps at doors (#realistic walk). Plan meters. Does not import three.

/** Door widths, meters. */
export const DOOR = { room: 1.0, entrance: 1.8 };

const SNAP = 0.01; // points this close count as the same
const DOOR_NEAR = 0.3; // a door this close to a wall cuts it
const MIN_RUN = 0.05; // shorter scraps left by a cut are dropped

const cm = (v) => Math.round(v * 100) / 100;
const list = (v) => (Array.isArray(v) ? v : []);
const isRing = (r) => Array.isArray(r) && r.length >= 3;

/** Where p falls on a-b: t from 0 to 1, and how far off the line it is. */
function along(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2 : 0;
  const tc = Math.max(0, Math.min(1, t));
  return { t, off: Math.hypot(p[0] - (a[0] + tc * dx), p[1] - (a[1] + tc * dy)) };
}

const edgesOf = (ring, kind) => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length], kind }));

/**
 * The floor's walls: [{ a, b, kind: "outer" | "inner" }]. A wall two rooms share comes out once, and a room wall on the
 * floor's outline is outer. Room doors and link doors cut a DOOR.room gap, entrances a DOOR.entrance gap in outer walls.
 */
export function wallRuns(floor) {
  const rings = [
    ...(isRing(floor?.outline) ? [[floor.outline, "outer"]] : []),
    ...[...list(floor?.rooms), ...list(floor?.links)].filter((r) => isRing(r?.outline)).map((r) => [r.outline, "inner"]),
  ];
  const edges = rings.flatMap(([ring, kind]) => edgesOf(ring, kind));
  const corners = rings.flatMap(([ring]) => ring);

  // Split every edge at any corner lying on it, so overlapping edges break into the same pieces, then drop repeats.
  const runs = new Map();
  for (const { a, b, kind } of edges) {
    const ts = [0, 1, ...corners.map((p) => along(p, a, b)).filter(({ t, off }) => off <= SNAP && t > 0 && t < 1).map(({ t }) => t)];
    ts.sort((x, y) => x - y);
    for (let i = 1; i < ts.length; i++) {
      if (ts[i] - ts[i - 1] < 1e-9) continue;
      const at = (t) => [cm(a[0] + (b[0] - a[0]) * t), cm(a[1] + (b[1] - a[1]) * t)];
      const [p, q] = [at(ts[i - 1]), at(ts[i])];
      const key = [p, q].map(String).sort().join("|");
      const had = runs.get(key);
      if (!had || (kind === "outer" && had.kind !== "outer")) runs.set(key, { a: p, b: q, kind });
    }
  }

  const doors = [
    ...[...list(floor?.rooms), ...list(floor?.links)].filter((r) => Array.isArray(r?.door)).map((r) => ({ at: r.door, width: DOOR.room, outerOnly: false })),
    ...list(floor?.entrances).filter((e) => Array.isArray(e?.at)).map((e) => ({ at: e.at, width: DOOR.entrance, outerOnly: true })),
  ];

  const out = [];
  for (const run of runs.values()) {
    const len = Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]);
    // Gaps along the run, in meters from a.
    const gaps = doors
      .filter((d) => !d.outerOnly || run.kind === "outer")
      .map((d) => ({ d, ...along(d.at, run.a, run.b) }))
      .filter(({ t, off }) => off <= DOOR_NEAR && t >= 0 && t <= 1)
      .map(({ d, t }) => [t * len - d.width / 2, t * len + d.width / 2])
      .sort((x, y) => x[0] - y[0]);
    let from = 0;
    const piece = (s, e) => {
      if (e - s < MIN_RUN) return;
      const at = (m) => [cm(run.a[0] + ((run.b[0] - run.a[0]) * m) / len), cm(run.a[1] + ((run.b[1] - run.a[1]) * m) / len)];
      out.push({ a: at(s), b: at(e), kind: run.kind });
    };
    for (const [s, e] of gaps) {
      piece(from, Math.min(s, len));
      from = Math.max(from, e);
    }
    piece(from, len);
  }
  return out;
}
