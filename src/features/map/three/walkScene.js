// The 3D scene of the walk (#67): the building's floors, the goal room and the route. Walkthrough.jsx drives it.
import { toCampus } from "../indoor/indoorData.js";
import { floorY, pointAt } from "./walkPath.js";
import { createStage, token } from "./stage.js";
import { isReducedMotion } from "../../../shell/motion.js";

const WALL = 1.2; // low cut away walls, so you can see into rooms
const SPEED = 9; // meters per second the marker moves

const middle = (pts) => pts.reduce(([a, b], [x, y]) => [a + x / pts.length, b + y / pts.length], [0, 0]);

/** The building's floors, the goal room and the route. Returns { setLine, goTo, arrive, dispose }. */
export function setup(three, host, { indoor, roomId }) {
  const stage = createStage(three, host, { near: 0.5, far: 3000, theme: () => theme(), overlay: () => {} });
  const { THREE, camera, controls, render, add, solid } = stage;
  controls.minDistance = 15;
  controls.maxDistance = 400;

  const ring = (pts) => pts.map((p) => toCampus(p, indoor));
  const label = (text, [x, y, z], cls) => {
    const el = document.createElement("div");
    el.className = `map-3d-label ${cls}`;
    el.textContent = text;
    const o = add(new three.CSS2DObject(el));
    o.position.set(x, y, z);
    return el;
  };
  // See-through floors, so the part of the route under an upper floor still shows.
  const slabMat = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.55, depthWrite: false });
  const wallMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const goalMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const goalFloorMat = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.35, depthWrite: false });
  const routeMat = new THREE.MeshLambertMaterial();
  const walkedMat = new THREE.MeshLambertMaterial();
  const markerMat = new THREE.MeshLambertMaterial();
  const haloMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });

  let goalTag = null;
  for (const floor of indoor.floors) {
    const y = floorY(floor.level, indoor);
    const goal = floor.rooms.find((r) => String(r.id).toUpperCase() === String(roomId).toUpperCase());
    const others = floor.rooms.filter((r) => r !== goal).map((r) => ring(r.outline));
    const slab = add(new THREE.Mesh(solid([ring(floor.outline)], 0.3), slabMat));
    slab.position.y = y - 0.3;
    const walls = add(new THREE.Mesh(solid([ring(floor.outline), ...others], WALL, { roof: false }), wallMat));
    walls.position.y = y;
    // The floor's name at its front left corner (the camera looks from the south).
    const [lx, lz] = ring(floor.outline).reduce((a, p) => (p[0] - p[1] < a[0] - a[1] ? p : a));
    label(floor.name || `Floor ${floor.level}`, [lx - 4, y + 0.5, lz + 2], "walk-floor"); // just outside the corner, off the walls
    if (goal) {
      // Solid walls but a see-through floor, so the goal never hides the route under it.
      const room = add(new THREE.Group());
      room.add(new THREE.Mesh(solid([ring(goal.outline)], WALL * 1.5, { roof: false }), goalMat));
      room.add(new THREE.Mesh(solid([ring(goal.outline)], 0.05), goalFloorMat));
      room.position.y = y;
      const [gx, gz] = middle(ring(goal.outline));
      goalTag = label(goal.name || `Room ${goal.id}`, [gx, y + WALL * 3, gz], "walk-goal");
    }
  }

  const marker = add(new THREE.Group());
  marker.add(new THREE.Mesh(new THREE.SphereGeometry(1.2, 24, 16), markerMat));
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.6, 32), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.5; // on the floor, under the ball
  marker.add(halo);
  let path = null;
  let walked = null; // the same tube over the walked part, drawn up to the marker
  let line = null;
  let s = 0; // where the marker is, in meters along the line

  function theme() {
    slabMat.color.set(token("--surface-hover"));
    wallMat.color.set(token("--border-strong"));
    goalMat.color.set(token("--accent"));
    goalFloorMat.color.set(token("--accent"));
    routeMat.color.set(token("--support-fill"));
    walkedMat.color.set(token("--good")); // done is green, like the marker and the progress bar
    markerMat.color.set(token("--good"));
    haloMat.color.set(token("--good"));
  }

  // Look at the middle of the building, from the south and above, far enough back to see all of it.
  const [cx, cz] = toCampus(middle(indoor.floors[0].outline), indoor);
  const top = floorY(Math.max(...indoor.floors.map((f) => f.level)), indoor);
  const span = Math.max(...indoor.floors.flatMap((f) => ring(f.outline).map(([x, z]) => Math.hypot(x - cx, z - cz)))) * 2;
  const home = new THREE.Vector3(cx, top / 2, cz);
  controls.target.copy(home);
  camera.position.set(cx, top / 2 + span * 1.5, cz + span * 1.3);
  controls.update();

  // The camera leans toward the marker but stays near the middle, so the whole building stays in view.
  const follow = (p) => {
    marker.position.set(...p);
    const delta = home.clone().lerp(marker.position, 0.5).sub(controls.target);
    controls.target.add(delta);
    camera.position.add(delta);
    if (walked && line?.total) walked.geometry.setDrawRange(0, Math.round((s / line.total) * walked.userData.segments) * walked.userData.perSegment);
    controls.update();
    render();
  };

  let anim = 0;
  const stop = () => cancelAnimationFrame(anim);
  stage.start();

  return {
    setLine(next) {
      stop();
      for (const t of [path, walked]) if (t) { stage.scene.remove(t); t.geometry.dispose(); }
      path = walked = null;
      line = next;
      s = 0;
      marker.visible = !!next;
      if (next) {
        const curve = new THREE.CurvePath();
        next.points.slice(1).forEach((p, i) => curve.add(new THREE.LineCurve3(new THREE.Vector3(...next.points[i]), new THREE.Vector3(...p))));
        const segments = Math.max(8, Math.ceil(next.total * 2)); // half a meter each, so the walked part ends right at the marker
        path = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, 0.3, 8), routeMat);
        walked = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, 0.36, 8), walkedMat);
        walked.userData = { segments, perSegment: 8 * 6 }; // TubeGeometry: 6 indices per radial step, per segment
        walked.geometry.setDrawRange(0, 0);
        stage.scene.add(path, walked);
        follow(next.points[0]);
      }
      render();
    },
    /** The goal's name pulses once you get there. */
    arrive(on) {
      goalTag?.classList.toggle("is-on", on);
    },
    /** Move the marker to distance `to`, then call done. Reduced motion jumps. */
    goTo(to, done) {
      stop();
      if (!line) return;
      const from = s;
      const ms = Math.min(2500, Math.max(300, (Math.abs(to - from) / SPEED) * 1000));
      if (isReducedMotion() || to === from) {
        s = to;
        follow(pointAt(line, s));
        done?.();
        return;
      }
      const t0 = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        s = from + (to - from) * t;
        follow(pointAt(line, s));
        if (t < 1) anim = requestAnimationFrame(tick);
        else done?.();
      };
      anim = requestAnimationFrame(tick);
    },
    dispose() {
      stop();
      for (const t of [path, walked]) t?.geometry.dispose();
      for (const m of [slabMat, wallMat, goalMat, goalFloorMat, routeMat, walkedMat, markerMat, haloMat]) m.dispose();
      stage.dispose();
    },
  };
}
