// The 3D scene of the walk (#67): the inside of the building (walls with doorways, furnished rooms, stairs and an elevator),
// a person who walks the route, and a camera that follows them. Walkthrough.jsx drives it.
import { toCampus } from "../indoor/indoorData.js";
import { floorY, poseAt, SPREAD } from "./walkPath.js";
import { createStage, perfMeter, token } from "./stage.js";
import { textureCanvas, TILE, worldUV } from "./textures.js";
import { wallRuns } from "./walls.js";
import { ringArea } from "./extrude.js";
import { furnish, kindOf } from "./furnish.js";
import { blocking, CHASE, chasePose } from "./chase.js";
import { labelBox, thinLabels } from "./labels.js";
import { isReducedMotion } from "../../../shell/motion.js";

const WALL_H = 3; // wall height, no ceilings so the camera sees in from above
const WALL_T = 0.15; // inner wall thickness
const OUTER_T = 0.25;
const SILL = 1; // outer walls: solid up to here, then glass up to HEAD, then solid to the top
const HEAD = 2.4;
const DOOR_H = 2.1;
const WALK_SPEED = 2.2; // m/s, a brisk walk (a real one is 1.4, but the demo should not drag)
const MAX_STEP_MS = 6000;
const FOLLOW = 0.12; // how much of the way to its place the camera moves each frame
const HANDS_OFF_MS = 2000; // after a drag, the camera eases back behind the walker
const FADED = 0.15; // opacity of a wall between the camera and the walker
const GHOST = 0.35; // whole building view: floors the walker is not on
const FAINT = 0.12; // follow view: the floor under the walker's
const EASE = 0.15; // how fast floors pull apart or close up, per frame
const RISER = 0.18;
const TREAD = 0.28;

const middle = (pts) => pts.reduce(([a, b], [x, y]) => [a + x / pts.length, b + y / pts.length], [0, 0]);
const unit = ([x, y]) => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};
const list = (v) => (Array.isArray(v) ? v : []);

/** The ring edge nearest p: [a, b]. */
function nearestEdge(p, ring) {
  let best = null;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    if (!best || d < best.d) best = { d, a, b };
  });
  return [best.a, best.b];
}

// Furniture parts in the piece's own frame: x is the way it faces, z across, y up. size [x, y, z], off [x, y, z].
const PARTS = {
  desk: [{ size: [0.5, 0.04, 0.7], off: [0, 0.74, 0], mat: "wood" }, { size: [0.03, 0.7, 0.66], off: [0.22, 0.37, 0], mat: "metal" }],
  chair: [
    { size: [0.42, 0.05, 0.42], off: [0, 0.46, 0], mat: "seat" },
    { size: [0.04, 0.42, 0.42], off: [-0.2, 0.7, 0], mat: "seat" },
    { size: [0.05, 0.44, 0.05], off: [0, 0.22, 0], mat: "metal" },
  ],
  table: [
    { size: [1, 0.04, 2], off: [0, 0.9, 0], mat: "wood" },
    { size: [0.9, 0.86, 0.05], off: [0, 0.44, 0.95], mat: "metal" },
    { size: [0.9, 0.86, 0.05], off: [0, 0.44, -0.95], mat: "metal" },
  ],
  board: [{ size: [0.03, 1.2, 3], off: [0, 1.5, 0], mat: "board" }],
  lectern: [{ size: [0.5, 1.1, 0.6], off: [0, 0.55, 0], mat: "wood" }],
  sink: [{ size: [0.55, 0.85, 0.6], off: [0, 0.43, 0], mat: "board" }],
};
const PROPS = [
  [/vending/i, [{ size: [0.8, 1.8, 0.9], off: [0, 0.9, 0], mat: "seat" }, { size: [0.02, 1.1, 0.6], off: [0.41, 1.1, 0], mat: "glass" }]],
  [/trophy/i, [{ size: [0.5, 0.9, 1.6], off: [0, 0.45, 0], mat: "wood" }, { size: [0.5, 1, 1.6], off: [0, 1.4, 0], mat: "glass" }]],
  [/fountain|water/i, [{ size: [0.4, 0.9, 0.5], off: [0, 0.45, 0], mat: "metal" }]],
];

/**
 * The building's floors, the goal room, the walker and the camera.
 * Returns { setLine(line, rides), goTo(s, done), arrive(on), setView(view, { focus }), dispose() }. line comes from walkLine
 * with spread 1 and lift 0, rides from transitions (the walker is out of sight while riding stairs or an elevator).
 * onRide(ride | null) hears when a ride starts and ends.
 */
export function setup(three, host, { indoor, roomId, onRide = () => {} }) {
  const meter = perfMeter(host); // ?perf in the address: frame rate and draw time over the view (#129)
  const stage = createStage(three, host, { near: 0.1, far: 3000, shadows: true, theme: () => theme(), overlay: (size) => thinRooms(size), onDraw: meter?.draw });
  const { THREE, camera, controls, render, add, solid } = stage;
  controls.minDistance = 2;
  controls.maxDistance = 400;
  const rot = ((indoor.rotation || 0) * Math.PI) / 180;
  const P = (p) => toCampus(p, indoor);
  const textures = [];

  const texture = (kind) => {
    const t = new THREE.CanvasTexture(textureCanvas(kind));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    textures.push(t);
    return t;
  };
  const lambert = (o = {}) => new THREE.MeshLambertMaterial(o);
  const see = (opacity) => ({ transparent: true, opacity, depthWrite: false });
  const mat = {
    wall: lambert(),
    faded: lambert(see(FADED)),
    ghost: lambert(see(GHOST)),
    faint: lambert(see(FAINT)),
    glass: lambert({ ...see(0.3), side: THREE.DoubleSide }),
    hall: lambert({ map: texture("tile") }),
    carpet: lambert({ map: texture("carpet") }),
    grass: lambert({ map: texture("grass") }),
    apron: lambert({ map: texture("concrete") }),
    wood: lambert(),
    seat: lambert(),
    metal: lambert(),
    door: lambert(),
    board: lambert(),
    goal: new THREE.MeshBasicMaterial(see(0.25)),
    route: new THREE.MeshBasicMaterial(see(0.55)),
    marker: lambert(),
  };
  function theme() {
    for (const k of ["wall", "faded", "ghost", "faint"]) mat[k].color.set(token("--walk-wall"));
    mat.glass.color.set(token("--walk-glass"));
    mat.hall.color.set(token("--walk-hall"));
    mat.carpet.color.set(token("--walk-carpet"));
    mat.grass.color.set(token("--map-grass"));
    mat.apron.color.set(token("--map-path"));
    mat.wood.color.set(token("--walk-wood"));
    mat.seat.color.set(token("--walk-seat"));
    mat.metal.color.set(token("--walk-metal"));
    mat.door.color.set(token("--walk-door"));
    mat.board.color.set(token("--walk-board"));
    mat.goal.color.set(token("--accent"));
    mat.route.color.set(token("--support-fill"));
    mat.marker.color.set(token("--good"));
    for (const one of signs) paintSign(one);
  }

  /** A slab of ground with tiles by world size. */
  const ground = (ring, thick, kind, m) => {
    const g = solid([ring], thick);
    g.setAttribute("uv", new THREE.BufferAttribute(worldUV(g.attributes.position.array, TILE[kind]), 2));
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  };
  /** A box along campus a to b, from y0 to y1, thick t. Ends overlap by half the thickness so corners close. */
  const along = (a, b, y0, y1, t, m) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + t;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, y1 - y0, t), m);
    mesh.position.set((a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2);
    mesh.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  /** A flat sign with text on it, in token colors. theme() paints it again when the theme changes. */
  const signs = [];
  const paintSign = ({ canvas, texture, text, bg, fg }) => {
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = token(bg);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = token(fg);
    ctx.font = `bold ${Math.round(canvas.height * 0.5)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width * 0.9);
    texture.needsUpdate = true;
  };
  const sign = (text, w, h, { bg = "--walk-seat", fg = "--walk-board" } = {}) => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = Math.round((256 * h) / w);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.push(texture);
    const one = { canvas, texture, text, bg, fg };
    signs.push(one);
    paintSign(one);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
  };
  const facing = (mesh, [nx, nz]) => { mesh.rotation.y = Math.atan2(nx, nz); return mesh; }; // a plane faces +z
  const label = (text, cls) => {
    const el = document.createElement("div");
    el.className = `map-3d-label ${cls}`;
    el.textContent = text;
    return { el, obj: new three.CSS2DObject(el) };
  };
  /** Box parts placed at campus [x, z] facing campus heading h (radians, atan2(dz, dx)), collected in batch by part. */
  const pieces = (parts, [x, z], h, batch) => {
    const [c, s] = [Math.cos(h), Math.sin(h)];
    for (const { size, off, mat: m } of parts) {
      const key = `${size}|${m}`;
      if (!batch.has(key)) batch.set(key, { size, m, at: [] });
      batch.get(key).at.push([x + off[0] * c - off[2] * s, off[1], z + off[0] * s + off[2] * c, -h]);
    }
  };
  /** One InstancedMesh per part: a classroom of desks is a handful of draws, not hundreds. */
  const flush = (batch, group) => {
    const o = new THREE.Object3D();
    for (const { size, m, at } of batch.values()) {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(...size), mat[m], at.length);
      at.forEach(([x, y, z, r], i) => {
        o.position.set(x, y, z);
        o.rotation.set(0, r, 0);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  };

  // The ground around the building, under the lowest floor.
  const all = indoor.floors.flatMap((f) => f.outline.map(P));
  const [x0, x1, z0, z1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const M = 40;
  const lawn = add(ground([[x0 - M, z0 - M], [x1 + M, z0 - M], [x1 + M, z1 + M], [x0 - M, z1 + M]], 0.1, "grass", mat.grass));
  lawn.position.y = -0.4;
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];

  const levels = indoor.floors.map((f) => f.level).sort((a, b) => a - b);
  let goalTag = null; // set while the floors are built
  const floors = indoor.floors.map((floor) => buildFloor(floor));

  function buildFloor(floor) {
    const group = add(new THREE.Group());
    const ring = floor.outline.map(P);
    const runs = []; // { a, b, meshes } in campus meters, for fading the ones in the way
    const labels = [];
    const roomTags = []; // shown in the whole building view, thinned so they never overlap
    const slab = ground(ring, 0.3, "tile", mat.hall);
    slab.position.y = -0.3;
    group.add(slab);

    // Floors of the rooms, carpet where people sit.
    for (const room of list(floor.rooms)) {
      const r = room.outline.map(P);
      const soft = ["classroom", "lecture", "office"].includes(kindOf(room));
      const f = ground(r, 0.02, soft ? "carpet" : "tile", soft ? mat.carpet : mat.hall);
      f.position.y = 0.005;
      group.add(f);
      const [rx, rz] = middle(r);
      if (String(room.id).toUpperCase() !== String(roomId).toUpperCase()) {
        const tag = label(kindOf(room) === "restroom" ? "Restroom" : room.name || `Room ${room.id}`, "walk-room");
        tag.obj.position.set(rx, WALL_H + 0.3, rz);
        tag.obj.visible = false;
        group.add(tag.obj);
        roomTags.push({ obj: tag.obj, name: tag.el.textContent, rank: ringArea(r) });
      } else {
        const glow = new THREE.Mesh(solid([r], 0.02), mat.goal);
        glow.position.y = 0.03;
        group.add(glow);
        const tag = label(room.name || `Room ${room.id}`, "walk-goal");
        tag.obj.position.set(rx, WALL_H + 0.8, rz);
        group.add(tag.obj);
        labels.push(tag.obj);
        goalTag = tag.el;
      }
    }

    // Walls: inner ones solid, outer ones with a band of windows.
    for (const run of wallRuns(floor)) {
      const [a, b] = [P(run.a), P(run.b)];
      const meshes = run.kind === "outer"
        ? [along(a, b, 0, SILL, OUTER_T, mat.wall), along(a, b, SILL, HEAD, OUTER_T * 0.4, mat.glass), along(a, b, HEAD, WALL_H, OUTER_T, mat.wall)]
        : [along(a, b, 0, WALL_H, WALL_T, mat.wall)];
      for (const m of meshes) group.add(m);
      runs.push({ a, b, meshes });
    }

    // Doors: a lintel over each, the leaf shut except the goal room's and the stairs', and a number plaque beside it.
    const doorway = (at, ring2d, { width = 1, leaf = "shut", plaque = null, t = WALL_T }) => {
      const [ea, eb] = nearestEdge(at, ring2d).map(P);
      const dir = unit([eb[0] - ea[0], eb[1] - ea[1]]);
      const c = P(at);
      const mid = middle(ring2d.map(P));
      let n = [-dir[1], dir[0]]; // into the room
      if ((mid[0] - c[0]) * n[0] + (mid[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];
      const half = width / 2;
      const lintel = along([c[0] - dir[0] * half, c[1] - dir[1] * half], [c[0] + dir[0] * half, c[1] + dir[1] * half], DOOR_H, WALL_H, t, mat.wall);
      group.add(lintel);
      runs.push({ a: [c[0] - dir[0] * half, c[1] - dir[1] * half], b: [c[0] + dir[0] * half, c[1] + dir[1] * half], meshes: [lintel] });
      const hinge = [c[0] - dir[0] * half, c[1] - dir[1] * half];
      const swing = (open, out = false) => {
        const k = out ? -1 : 1;
        const v = [dir[0] * Math.cos(open) + n[0] * k * Math.sin(open), dir[1] * Math.cos(open) + n[1] * k * Math.sin(open)];
        return [hinge, [hinge[0] + v[0] * (width - 0.04), hinge[1] + v[1] * (width - 0.04)]];
      };
      if (leaf === "shut") group.add(along(...swing(0), 0, DOOR_H, 0.05, mat.door));
      if (leaf === "open") group.add(along(...swing((80 * Math.PI) / 180), 0, DOOR_H, 0.05, mat.door));
      if (leaf === "metal") group.add(along(...swing(0), 0, DOOR_H, 0.06, mat.metal));
      if (plaque) {
        const p = plaque;
        p.position.set(c[0] + dir[0] * (half + 0.3) - n[0] * (t / 2 + 0.01), 1.5, c[1] + dir[1] * (half + 0.3) - n[1] * (t / 2 + 0.01));
        group.add(facing(p, [-n[0], -n[1]]));
      }
      return { c, dir, n };
    };

    for (const room of list(floor.rooms)) {
      const goal = String(room.id).toUpperCase() === String(roomId).toUpperCase();
      const text = kindOf(room) === "restroom" ? "Restroom" : room.id;
      doorway(room.door, room.outline, { leaf: goal ? "open" : "shut", plaque: sign(text, 0.3, 0.2) });
    }

    // Entrances: glass doors standing open, and a concrete apron outside.
    for (const e of list(floor.entrances)) {
      const { c, dir, n } = doorway(e.at, floor.outline, { width: 1.8, leaf: "none", t: OUTER_T });
      const out = [-n[0], -n[1]];
      for (const k of [-1, 1]) {
        const h = [c[0] + dir[0] * 0.9 * k, c[1] + dir[1] * 0.9 * k];
        group.add(along(h, [h[0] + out[0] * 0.85, h[1] + out[1] * 0.85], 0.02, DOOR_H, 0.04, mat.glass));
      }
      const w = 3;
      const apron = ground([
        [c[0] - dir[0] * w, c[1] - dir[1] * w],
        [c[0] + dir[0] * w, c[1] + dir[1] * w],
        [c[0] + dir[0] * w + out[0] * 8, c[1] + dir[1] * w + out[1] * 8],
        [c[0] - dir[0] * w + out[0] * 8, c[1] - dir[1] * w + out[1] * 8],
      ], 0.29, "concrete", mat.apron);
      apron.position.y = -0.3;
      group.add(apron);
    }

    // Stairs and elevators: a doorway into the shaft, steps up to the next floor, or a hanging sign if the file has no shaft.
    for (const link of list(floor.links)) {
      const name = link.name || link.id;
      if (Array.isArray(link.outline) && Array.isArray(link.door)) {
        doorway(link.door, link.outline, { leaf: link.kind === "elevator" ? "none" : "open", plaque: sign(name, 0.5, 0.2) }); // elevator doors stand open, so the walker steps in
        const above = indoor.floors.some((f) => f.level > floor.level && list(f.links).some((l) => l.id === link.id));
        if (link.kind === "stairs" && above) flight(link, group);
      } else {
        const s = sign(name, 1.2, 0.3, { bg: "--support-fill" });
        const [x, z] = P(link.at);
        s.position.set(x, 2.5, z);
        group.add(s);
      }
    }

    // Furniture and landmark props, drawn in batches.
    const batch = new Map();
    for (const room of list(floor.rooms)) {
      for (const item of furnish(room)) {
        const parts = item.type === "board" ? PARTS.board.map((p) => ({ ...p, size: [p.size[0], p.size[1], item.width] })) : PARTS[item.type];
        pieces(parts, P(item.at), item.heading + rot, batch);
      }
    }

    // Landmarks: a prop facing the nearest hall, or a hanging sign.
    for (const mark of list(floor.landmarks)) {
      if (!Array.isArray(mark.at)) continue;
      const prop = PROPS.find(([re]) => re.test(mark.name))?.[1];
      const near = list(floor.walk).flatMap((line) => line.slice(1).map((b, i) => [line[i], b]))
        .map(([a, b]) => {
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const t = Math.max(0, Math.min(1, ((mark.at[0] - a[0]) * dx + (mark.at[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          return [a[0] + t * dx, a[1] + t * dy];
        })
        .sort((p, q) => Math.hypot(p[0] - mark.at[0], p[1] - mark.at[1]) - Math.hypot(q[0] - mark.at[0], q[1] - mark.at[1]))[0];
      const h = near ? Math.atan2(near[1] - mark.at[1], near[0] - mark.at[0]) + rot : 0;
      if (prop) pieces(prop, P(mark.at), h, batch);
      else {
        const s = sign(mark.name, 1.2, 0.3);
        const [x, z] = P(mark.at);
        s.position.set(x, 2.5, z);
        group.add(s);
      }
    }

    flush(batch, group);

    const floorTag = label(floor.name || `Floor ${floor.level}`, "walk-floor");
    const [lx, lz] = ring.reduce((a, p) => (p[0] - p[1] < a[0] - a[1] ? p : a)); // front left corner from the south
    floorTag.obj.position.set(lx - 4, 0.5, lz + 2);
    group.add(floorTag.obj);
    labels.push(floorTag.obj);
    group.traverse((o) => { if (o.isMesh) o.userData.base = o.material; }); // ghosting and fading swap materials, then put these back
    return { level: floor.level, group, runs, labels, roomTags, floorTag, look: null };
  }

  /** A straight flight of steps in the stairwell, from this floor to the next, starting by the door. */
  function flight(link, group) {
    const ring = link.outline.map(P);
    const edges = ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
    const [la, lb] = edges.reduce((p, e) => (Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]) > Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) ? e : p));
    const u = unit([lb[0] - la[0], lb[1] - la[1]]);
    let w = [-u[1], u[0]];
    const mid = middle(ring);
    if ((mid[0] - la[0]) * w[0] + (mid[1] - la[1]) * w[1] < 0) w = [-w[0], -w[1]];
    const proj = (p, v) => (p[0] - la[0]) * v[0] + (p[1] - la[1]) * v[1];
    const [u0, u1] = [Math.min(...ring.map((p) => proj(p, u))), Math.max(...ring.map((p) => proj(p, u)))];
    const width = Math.max(...ring.map((p) => proj(p, w)));
    const n = Math.ceil(indoor.floorHeight / RISER);
    const tread = Math.min(TREAD, (u1 - u0 - 0.6) / n);
    const door = proj(P(link.door), u);
    const up = Math.abs(door - u0) < Math.abs(door - u1) ? 1 : -1; // the bottom step is at the door's end
    const start = up > 0 ? u0 + 0.3 : u1 - 0.3;
    const across = width / 2;
    const fw = Math.min(1.4, width - 0.4);
    const rise = indoor.floorHeight / n;
    for (let i = 0; i < n; i++) {
      const s = start + up * (i + 0.5) * tread;
      const step = new THREE.Mesh(new THREE.BoxGeometry(tread, (i + 1) * rise, fw), mat.hall);
      step.position.set(la[0] + u[0] * s + w[0] * across, ((i + 1) * rise) / 2, la[1] + u[1] * s + w[1] * across);
      step.rotation.y = -Math.atan2(u[1], u[0]);
      step.castShadow = step.receiveShadow = true;
      group.add(step);
    }
  }

  let disposed = false;
  // The walker: the person once loaded, a ball until then (and for good if the model fails).
  const ball = add(new THREE.Mesh(new THREE.SphereGeometry(0.35, 24, 16), mat.marker));
  let person = null;
  import("./walker.js")
    .then(({ loadWalker }) => loadWalker(three))
    .then((w) => {
      if (disposed) return w.dispose();
      person = w;
      add(w.object);
      ball.visible = false;
    })
    .catch((err) => console.error("The walker did not load, using the ball instead.", err));

  let line = null;
  let rides = [];
  let route = null; // the thin line on the floor ahead of the walker
  let s = 0;
  let move = null; // { from, to, t0, ms, done }
  let spread = 1;
  let view = "follow";
  let focus = false; // the whole building view centers on the walker (Where am I?)
  let settling = false; // the whole building view moves the camera into place, then leaves it to you
  let lastRide = null;
  let walkerAt = null;
  let touching = false;
  let touched = 0;
  let zoom = 1; // Follow: scroll or pinch changes how far back the camera sits, and it stays that way
  const CHASE_REACH = Math.hypot(CHASE.back + CHASE.ahead, CHASE.up - 1.2); // camera to look point at zoom 1
  controls.addEventListener("start", () => { touching = true; settling = false; });
  controls.addEventListener("end", () => {
    touching = false;
    touched = performance.now();
    if (view === "follow") zoom = Math.min(5, Math.max(0.3, camera.position.distanceTo(controls.target) / CHASE_REACH));
  });
  const onKey = () => { touched = performance.now(); }; // arrow keys pan the camera with no start or end event
  host.addEventListener("keydown", onKey);

  const youAreHere = label("You are here", "walk-here is-on");
  add(youAreHere.obj);
  const north = label("North", "walk-floor");
  add(north.obj);

  const lift = (p, up = 0) => [p[0], p[1] * spread + up, p[2]];

  function buildRoute() {
    if (route) {
      stage.scene.remove(route);
      route.geometry.dispose();
      route = null;
    }
    if (!line || line.points.length < 2) return;
    const curve = new THREE.CurvePath();
    const up = (p) => new THREE.Vector3(p[0], p[1] + 0.05, p[2]); // at spread 1; scale.y spreads it with the floors
    line.points.slice(1).forEach((p, i) => curve.add(new THREE.LineCurve3(up(line.points[i]), up(p))));
    const segments = Math.max(8, Math.ceil(line.total * 2));
    route = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, 0.06, 6), mat.route);
    route.userData = { segments, perSegment: 6 * 6 };
    stage.scene.add(route);
  }

  /** A floor's look: full, ghost (see through), faint (barely there) or hidden. */
  const setLook = (f, look) => {
    if (f.look === look) return;
    f.look = look;
    f.group.visible = look !== "hidden";
    const m = look === "ghost" ? mat.ghost : look === "faint" ? mat.faint : null;
    f.group.traverse((o) => { if (o.isMesh) o.material = m || o.userData.base; });
  };

  /** Where the camera goes in the whole building view: the stack from the south, or close in on the walker. */
  const buildingPose = () => {
    const span = Math.max(x1 - x0, z1 - z0);
    const target = focus && walkerAt ? walkerAt : [cx, floorY(levels.at(-1), indoor, SPREAD) / 2, cz];
    const d = focus ? span * 0.7 : span * 1.5;
    return { position: [target[0], target[1] + d * 1.1, target[2] + d], target };
  };

  /** Place everything for distance s and move the camera. snap skips all easing. */
  function place(snap = false) {
    const k = snap || isReducedMotion() ? 1 : null;
    const wantSpread = view === "building" ? SPREAD : 1;
    spread += (wantSpread - spread) * (k ?? EASE);
    if (Math.abs(wantSpread - spread) < 0.001) spread = wantSpread;
    for (const f of floors) f.group.position.y = floorY(f.level, indoor, spread);

    const pose = line ? poseAt(line, s) : null;
    const at = pose ? lift(pose.at) : null;
    walkerAt = at;
    const ride = (pose && rides.find((r) => s > r.s0 + 0.01 && s < r.s1 - 0.01)) || null;
    if (ride !== lastRide) {
      lastRide = ride;
      onRide(ride);
    }
    const walker = person?.object || ball;
    walker.visible = !!pose && !ride;
    if (pose) {
      walker.position.set(at[0], at[1] + (person ? 0 : 1), at[2]);
      walker.rotation.y = -pose.heading;
    }
    if (route) {
      // Follow: from the walker to the next stairs or elevator, since the rest is on another floor. Whole building: all of it.
      const { segments, perSegment } = route.userData;
      const end = view === "building" ? line.total : ride ? s : rides.find((r) => r.s0 >= s)?.s0 ?? line.total;
      const index = (d) => Math.floor((d / (line.total || 1)) * segments) * perSegment;
      route.geometry.setDrawRange(index(s), Math.max(0, index(end) - index(s)));
      route.scale.y = spread;
    }

    // Follow: the walker's floor, and the one under it faintly. Whole building: every floor, the walker's solid, the rest see through.
    const level = pose?.floor ?? levels[0];
    const below = levels[levels.indexOf(level) - 1];
    for (const f of floors) {
      setLook(f, f.level === level ? "full" : view === "building" ? "ghost" : f.level === below ? "faint" : "hidden");
      for (const l of f.labels) l.visible = f.group.visible && (l !== f.floorTag.obj || view === "building");
      if (view !== "building" || f.level !== level) for (const t of f.roomTags) t.obj.visible = false;
    }
    youAreHere.obj.visible = view === "building" && walker.visible;
    if (at) youAreHere.obj.position.set(at[0], at[1] + 2.4, at[2]);
    north.obj.visible = view === "building";
    north.obj.position.set(cx, floorY(levels.at(-1), indoor, spread) + WALL_H + 1, z0 - 1); // above the top floor's north edge (campus north is -z)

    if (view === "follow" && pose && !touching && performance.now() - touched > HANDS_OFF_MS) {
      const want = chasePose({ at, heading: pose.heading }, CHASE, zoom);
      camera.position.lerp(new THREE.Vector3(...want.position), k ?? FOLLOW);
      controls.target.lerp(new THREE.Vector3(...want.target), k ?? FOLLOW);
      controls.update();
    }
    if (view === "building" && (settling || snap)) {
      const want = buildingPose();
      const [p, t] = [new THREE.Vector3(...want.position), new THREE.Vector3(...want.target)];
      camera.position.lerp(p, k ?? FOLLOW);
      controls.target.lerp(t, k ?? FOLLOW);
      controls.update();
      if (camera.position.distanceTo(p) < 0.3 && spread === SPREAD) settling = false;
    }

    // Follow: walls between the camera and the walker fade, so the walker never hides behind one.
    const floor = floors.find((f) => f.level === level);
    const hide = pose && view === "follow" ? blocking(floor.runs, camera.position.toArray(), at) : new Set();
    floor.runs.forEach((r, i) => {
      for (const m of r.meshes) if (m.userData.base !== mat.glass) m.material = hide.has(i) ? mat.faded : m.userData.base;
    });
  }

  /** Whole building view: names of the rooms on the walker's floor, as many as fit without overlapping. */
  function thinRooms({ w, h }) {
    if (view !== "building") return;
    const floor = floors.find((f) => f.look === "full");
    if (!floor) return;
    const v = new THREE.Vector3();
    const items = floor.roomTags.map((t, i) => {
      t.obj.getWorldPosition(v).project(camera);
      return { id: i, rank: t.rank, box: labelBox(t.name, ((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h) };
    });
    const show = thinLabels(items, [], { w, h });
    floor.roomTags.forEach((t, i) => { t.obj.visible = show.has(i); });
  }

  // One loop: moves the walker, plays its walk, eases the camera, draws.
  let last = performance.now();
  let frame = 0;
  const loop = (now) => {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    let speed = 0;
    if (move) {
      const t = Math.min(1, (now - move.t0) / move.ms);
      s = move.from + (move.to - move.from) * t;
      speed = Math.abs(move.to - move.from) / (move.ms / 1000);
      if (t >= 1) {
        const done = move.done;
        move = null;
        done?.();
      }
    }
    person?.walk(speed > 0 && !lastRide);
    person?.update(isReducedMotion() ? 0 : dt, speed || undefined);
    place();
    render();
  };

  // Before a route: look at the whole building from the south.
  const span = Math.max(x1 - x0, z1 - z0);
  controls.target.set(cx, 0, cz);
  camera.position.set(cx, span * 0.9, cz + span * 0.9);
  controls.update();
  stage.start();
  meter?.start(stage.tier);
  frame = requestAnimationFrame(loop);

  return {
    setLine(next, nextRides = []) {
      move = null;
      line = next;
      rides = nextRides;
      s = 0;
      buildRoute();
      place(true);
    },
    /** "follow" or "building". focus: the whole building view centers on the walker (Where am I?). */
    setView(next, { focus: onWalker = false } = {}) {
      view = next;
      focus = onWalker;
      settling = true;
      touched = 0; // back in Follow, the camera goes behind the walker right away
      if (isReducedMotion()) place(true);
    },
    /** The goal's name pulses once you get there. */
    arrive(on) {
      goalTag?.classList.toggle("is-on", on);
    },
    /** Walk the person to distance `to`, then call done. Reduced motion jumps. */
    goTo(to, done) {
      move = null;
      if (!line) return;
      if (isReducedMotion() || to === s) {
        s = to;
        place(true);
        done?.();
        return;
      }
      const ms = Math.min(MAX_STEP_MS, Math.max(300, (Math.abs(to - s) / WALK_SPEED) * 1000));
      move = { from: s, to, t0: performance.now(), ms, done };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      host.removeEventListener("keydown", onKey);
      person?.dispose();
      route?.geometry.dispose();
      for (const m of Object.values(mat)) m.dispose();
      for (const t of textures) t.dispose();
      meter?.remove();
      stage.dispose();
    },
  };
}
