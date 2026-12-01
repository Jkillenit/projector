import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Chip, Segmented } from "../../../components/ui/index.jsx";
import { loadJson, saveJson } from "../../../lib/storage.js";
import { buildGraph, route } from "../indoor/route.js";
import { feet, steps as stepsOf } from "../indoor/steps.js";
import { toCampus } from "../indoor/indoorData.js";
import { floorY, pointAt, walkLine } from "./walkPath.js";
import { createStage, hasWebGL, loadThree, NO_LOAD, NO_WEBGL, token } from "./stage.js";
import { isReducedMotion } from "../../../shell/motion.js";

const WALL = 1.2; // low cut away walls, so you can see into rooms
const SPEED = 9; // meters per second the marker moves
const PAUSE_MS = 700; // between steps while playing
const READ_MS = 2500; // between steps while playing with steps only, time to read
const STEPS_ONLY = "studyHub.v2.prefs.walkStepsOnly";

const middle = (pts) => pts.reduce(([a, b], [x, y]) => [a + x / pts.length, b + y / pts.length], [0, 0]);

/** The building's floors, the goal room and the route. Returns { setLine, goTo, arrive, dispose }. */
function setup(three, host, { indoor, roomId }) {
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

/** The photo for the current step (#70): from the indoor folder in Live mode, Demo Hall's drawings in Demo mode. */
function StepPhoto({ photo }) {
  // Keep the url with its photo: on a step without one, the last step's url must not show (it crashed Play).
  const [got, setGot] = useState(null);
  useEffect(() => {
    let live = true;
    if (photo) {
      Promise.resolve(window.studyHub?.indoor?.photo?.(photo.file))
        .then((r) => live && r?.ok && setGot({ photo, url: r.url }))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [photo]);
  return photo && got?.photo === photo ? <img className="walk-photo" src={got.url} alt={photo.alt} /> : null;
}

/**
 * Walk from a door to a room in 3D (#67): floors pulled apart, low walls, the route and a marker that follows the steps.
 * "Steps only" (#69) shows the plain steps with no 3D: anyone can pick it, and it is the only view without WebGL.
 * Esc or "Back to map" calls onClose.
 */
export function Walkthrough({ indoor, roomId, onClose }) {
  const graph = useMemo(() => buildGraph(indoor), [indoor]);
  const [stepFree, setStepFree] = useState(false);
  const [door, setDoor] = useState(undefined); // entrance id; undefined is the main door
  const walk = useMemo(() => route(graph, door, roomId, { stepFree }), [graph, door, roomId, stepFree]);
  const list = useMemo(() => stepsOf(walk, indoor), [walk, indoor]);
  const line = useMemo(() => (walk.points.length ? walkLine(walk, list, indoor) : null), [walk, list, indoor]);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  playingRef.current = playing;

  const host = useRef(null);
  const scene = useRef(null);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState("");
  const [noGL] = useState(() => !hasWebGL());
  const [picked, setPicked] = useState(() => loadJson(STEPS_ONLY, false) === true);
  const stepsOnly = picked || noGL || !!note;
  const pickView = (v) => {
    setPicked(v === "steps");
    saveJson(STEPS_ONLY, v === "steps");
  };

  useEffect(() => {
    let gone = false;
    setReady(false);
    if (stepsOnly) return undefined;
    loadThree()
      .then((three) => {
        if (gone) return;
        scene.current = setup(three, host.current, { indoor, roomId });
        setReady(true);
      })
      .catch(() => !gone && setNote(`${NO_LOAD} Here are the steps.`));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
    // stepsOnly is in the deps: switching back to 3D builds the scene again.
  }, [indoor, roomId, stepsOnly]);

  // A new route starts over at its first step. Switching views keeps your place.
  useEffect(() => {
    setAt(0);
    setPlaying(false);
  }, [line]);
  useEffect(() => {
    if (ready) scene.current?.setLine(line);
  }, [ready, line]);

  // Move to the current step; while playing, go on to the next one. Steps only has no marker, so it just waits.
  useEffect(() => {
    if (!line || (!ready && !stepsOnly)) return undefined;
    let timer;
    const next = () => {
      if (!playingRef.current) return;
      if (at < list.length - 1) timer = setTimeout(() => setAt((a) => Math.min(a + 1, list.length - 1)), stepsOnly ? READ_MS : PAUSE_MS);
      else setPlaying(false);
    };
    if (stepsOnly) next();
    else scene.current?.goTo(line.stepEnds[at] ?? 0, next);
    return () => clearTimeout(timer);
  }, [ready, stepsOnly, line, at, list.length, playing]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const last = list.length - 1;
  const jump = (i) => { setPlaying(false); setAt(Math.max(0, Math.min(last, i))); };
  const room = walk.room?.name || `Room ${roomId}`;
  const entrances = indoor.floors.flatMap((f) => f.entrances || []);
  const arrived = at === last && !playing && last > 0;
  const level = list[at]?.points.at(-1)?.floor;
  const floorName = indoor.floors.find((f) => f.level === level)?.name || (level != null ? `Floor ${level}` : "");

  useEffect(() => {
    if (ready) scene.current?.arrive(arrived);
  }, [ready, arrived]);

  return (
    <div className={`map-body${stepsOnly ? " is-steps" : ""}`}>
      {stepsOnly ? null : (
        <div className="map-frame">
          <div ref={host} className="map-3d" tabIndex={0} role="application" aria-label={`3D walk to ${room} in ${indoor.name}. Drag to turn, scroll to zoom.`}>
            {ready ? null : <p className="map-3d-wait t-small t-muted">Loading 3D…</p>}
          </div>
        </div>
      )}

      <Card className="map-side walk-side">
        <div className="walk-head">
          <div>
            <h2 className="t-title">Walk to {room}</h2>
            <p className="t-small t-muted">
              {indoor.name}
              {walk.reason ? "" : ` · about ${feet(walk.meters)} feet${walk.floors.length > 1 ? `, ${walk.floors.length} floors` : ""}`}
            </p>
          </div>
          <Button size="sm" onClick={onClose}>Back to map</Button>
        </div>

        {walk.reason ? (
          <p role="status">{walk.reason}</p>
        ) : (
          <>
            <div className={`walk-now${arrived ? " is-arrived" : ""}`}>
              <p className="walk-now-meta t-small">{arrived ? "You're there" : `Step ${at + 1} of ${list.length}`}{floorName ? ` · ${floorName}` : ""}</p>
              <p className="walk-now-text" aria-live="polite">{list[at]?.text}</p>
              <div className="walk-bar" aria-hidden="true"><span style={{ width: `${last > 0 ? (at / last) * 100 : 100}%` }} /></div>
              <div className="walk-controls">
                <Button size="sm" aria-label="Back one step" disabled={at === 0} onClick={() => jump(at - 1)}>Back</Button>
                {playing ? (
                  <Button size="sm" onClick={() => setPlaying(false)}>Pause</Button>
                ) : (
                  <Button size="sm" variant="primary" onClick={() => { setAt(at >= last ? 0 : at + 1); setPlaying(true); }}>{at >= last ? "Walk it again" : at === 0 ? "Start walking" : "Keep going"}</Button>
                )}
                <Button size="sm" aria-label="Next step" disabled={at >= last} onClick={() => jump(at + 1)}>Next</Button>
              </div>
            </div>
            <StepPhoto photo={list[at]?.photo} />
            <ol className="walk-steps">
              {list.map((s, i) => (
                <li key={i}>
                  <button type="button" className={i === at ? "is-on" : i < at ? "is-done" : ""} aria-current={i === at ? "step" : undefined} onClick={() => jump(i)}>
                    {s.text}
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}

        <div className="walk-options">
          <p className="t-small t-muted">Route options</p>
          <div className="ui-chips" role="group" aria-label="How to get in">
            <Chip filter pressed={stepFree} onClick={() => setStepFree((v) => !v)}>Step free</Chip>
            {entrances.map((e) => (
              <Chip key={e.id} filter pressed={(door ?? walk.from?.id) === e.id} onClick={() => setDoor(e.id)}>{e.name || e.id}</Chip>
            ))}
          </div>
          {noGL || note ? (
            <p className="t-small t-muted" role="status">{note || `${NO_WEBGL} Here are the steps.`}</p>
          ) : (
            <Segmented label="View" options={[["3d", "3D"], ["steps", "Steps only"]]} value={picked ? "steps" : "3d"} onChange={pickView} />
          )}
        </div>
      </Card>
    </div>
  );
}
