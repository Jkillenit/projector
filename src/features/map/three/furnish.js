// Pure: furniture for a room in the 3D walk, laid out from its outline and door. Plan meters. Does not import three.
import { inRing, ringArea } from "./extrude.js";
import { ROOM_KINDS } from "../indoor/indoorData.js";

const WALL_GAP = 0.6; // rows and columns start this far from the walls
const EDGE_GAP = 0.1; // no corner of a piece closer than this to a wall
const DOOR_CLEAR = 1.2; // no piece's middle closer than this to the door
const BOARD_MAX = 3;

/** Each piece's size on the floor, meters: [along the way it faces, across]. The board's width comes with the item. */
export const FOOTPRINT = { desk: [0.5, 0.7], chair: [0.42, 0.42], table: [1, 2], lectern: [0.5, 0.6], sink: [0.55, 0.6], board: [0.03, BOARD_MAX] };
const CLASSROOM_M2 = 30; // a room with no kind this big is a classroom, smaller an office

/** The room's kind: its own if it has a known one, else a classroom or office by size. */
export const kindOf = (room) => (ROOM_KINDS.includes(room?.kind) ? room.kind : ringArea(room?.outline || []) >= CLASSROOM_M2 ? "classroom" : "office");

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const len = (a) => Math.hypot(a[0], a[1]);
const toward = ([x, y]) => Math.atan2(y, x);

function edgeDist(p, a, b) {
  const d = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1)));
  return len(sub(p, [a[0] + t * d[0], a[1] + t * d[1]]));
}

/**
 * The room's furniture: [{ type, at: [x, y], heading }]. heading is the way the piece faces, atan2(dy, dx) in plan meters.
 * Desks and chairs face the front: the wall whose middle is farthest from the door. The board and lectern face the room.
 * Every corner of every piece stays inside the room (the board carries its own width, to fit its wall).
 */
export function furnish(room) {
  const ring = room?.outline;
  if (!Array.isArray(ring) || ring.length < 3 || !Array.isArray(room.door)) return [];
  const kind = kindOf(room);
  if (kind === "storage") return [];

  const edges = ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
  const fits = (p, type, heading) => {
    const [hx, hz] = FOOTPRINT[type].map((v) => v / 2);
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [p[0] + c * hx * a - s * hz * b, p[1] + s * hx * a + c * hz * b]);
    return len(sub(p, room.door)) > DOOR_CLEAR && corners.every((q) => inRing(q, ring) && edges.every(([a, b]) => edgeDist(q, a, b) >= EDGE_GAP));
  };
  const mid = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [fa, fb] = edges.reduce((best, e) => (len(sub(mid(e), room.door)) > len(sub(mid(best), room.door)) ? e : best));
  const u = sub(fb, fa).map((v) => v / len(sub(fb, fa))); // along the front wall
  const center = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
  let n = [-u[1], u[0]]; // into the room
  if (dot(n, sub(center, fa)) < 0) n = [-n[0], -n[1]];
  const at = (s, d) => [fa[0] + u[0] * s + n[0] * d, fa[1] + u[1] * s + n[1] * d];
  const faceFront = toward([-n[0], -n[1]]);
  const faceRoom = toward(n);
  // How far the room reaches along the front wall and back from it.
  const spanU = ring.map((p) => dot(sub(p, fa), u));
  const depth = Math.max(...ring.map((p) => dot(sub(p, fa), n)));
  const [u0, u1] = [Math.min(...spanU), Math.max(...spanU)];

  const out = [];
  const grid = (start, rowPitch, colPitch, place) => {
    for (let d = start; d <= depth; d += rowPitch) for (let s = u0 + WALL_GAP; s <= u1 - WALL_GAP + 1e-9; s += colPitch) place(s, d);
  };
  const frontPieces = () => {
    const m = len(sub(fb, fa)) / 2; // the front wall's middle, not the room's: in an L shaped room those differ
    out.push({ type: "board", at: at(m, 0.1), heading: faceRoom, width: Math.min(BOARD_MAX, len(sub(fb, fa)) - 0.4) });
    if (fits(at(m, 1), "lectern", faceRoom)) out.push({ type: "lectern", at: at(m, 1), heading: faceRoom });
  };

  if (kind === "classroom" || kind === "lecture") {
    frontPieces();
    grid(2.5, kind === "lecture" ? 1.0 : 1.2, 0.9, (s, d) => {
      const [desk, chair] = [at(s, d), at(s, d + 0.5)];
      if (fits(desk, "desk", faceFront) && fits(chair, "chair", faceFront)) out.push({ type: "desk", at: desk, heading: faceFront }, { type: "chair", at: chair, heading: faceFront });
    });
  } else if (kind === "lab") {
    frontPieces();
    grid(2.5, 2.0, 2.5, (s, d) => fits(at(s, d), "table", faceFront) && out.push({ type: "table", at: at(s, d), heading: faceFront }));
  } else if (kind === "office") {
    const [desk, chair] = [center, [center[0] - n[0] * 0.6, center[1] - n[1] * 0.6]];
    if (fits(desk, "desk", faceFront) && fits(chair, "chair", faceFront)) out.push({ type: "desk", at: desk, heading: faceFront }, { type: "chair", at: chair, heading: faceFront });
  } else if (kind === "restroom") {
    for (let s = u0 + WALL_GAP; s <= u1 - WALL_GAP + 1e-9; s += 0.8) {
      const p = at(s, WALL_GAP);
      if (fits(p, "sink", faceRoom)) out.push({ type: "sink", at: p, heading: faceRoom });
    }
  }
  return out;
}
