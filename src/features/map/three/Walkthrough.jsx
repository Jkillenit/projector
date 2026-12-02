import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Chip, Segmented } from "../../../components/ui/index.jsx";
import { loadJson, saveJson } from "../../../lib/storage.js";
import { buildGraph, route } from "../indoor/route.js";
import { feet, steps as stepsOf } from "../indoor/steps.js";
import { fromOutside, OUTSIDE, throughShafts, transitions, walkLine } from "./walkPath.js";
import { hasWebGL, loadThree, NO_LOAD, NO_WEBGL } from "./stage.js";
import { viewFrom } from "./walkView.js";

const PAUSE_MS = 700; // between steps while playing
const READ_MS = 2500; // between steps while playing with steps only, time to read
const STEPS_ONLY = "studyHub.v2.prefs.walkStepsOnly"; // older choice, read once by viewFrom
const VIEW = "studyHub.v2.prefs.walkView";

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
  // The real building (spread 1, feet on the floor), starting just outside the door. Rides move with the outside stretch.
  const { line, rides } = useMemo(() => {
    if (!walk.points.length) return { line: null, rides: [] };
    const through = throughShafts(walk, indoor); // in the stairwell or elevator door, and out again upstairs
    const base = walkLine(through, list, indoor, 1, 0);
    return { line: fromOutside(base, OUTSIDE), rides: transitions(through, base).map((r) => ({ ...r, s0: r.s0 + OUTSIDE, s1: r.s1 + OUTSIDE })) };
  }, [walk, list, indoor]);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  playingRef.current = playing;

  const host = useRef(null);
  const scene = useRef(null);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState("");
  const [noGL] = useState(() => !hasWebGL());
  const [view, setView] = useState(() => viewFrom(loadJson(VIEW, null), loadJson(STEPS_ONLY, false)));
  const stepsOnly = view === "steps" || noGL || !!note;
  const focusWalker = useRef(false); // Where am I? centers the whole building view on the walker, once
  const pickView = (v) => {
    setView(v);
    saveJson(VIEW, v);
  };
  const whereAmI = () => {
    focusWalker.current = true;
    setView("building"); // not saved: next time opens in the view you picked
  };
  const [ride, setRide] = useState(null);

  useEffect(() => {
    let gone = false;
    setReady(false);
    if (stepsOnly) return undefined;
    // The scene code loads with three, so the 2D map does not carry it.
    Promise.all([loadThree({ gltf: true }), import("./walkScene.js")])
      .then(([three, { setup }]) => {
        if (gone) return;
        scene.current = setup(three, host.current, { indoor, roomId, onRide: setRide });
        setReady(true);
      })
      .catch((err) => {
        console.error("The 3D walk did not load.", err);
        if (!gone) setNote(`${NO_LOAD} Here are the steps.`);
      });
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
      setRide(null);
    };
    // stepsOnly is in the deps: switching back to 3D builds the scene again.
  }, [indoor, roomId, stepsOnly]);

  // A new route starts over at its first step. Switching views keeps your place.
  useEffect(() => {
    setAt(0);
    setPlaying(false);
  }, [line]);
  useEffect(() => {
    if (ready) scene.current?.setLine(line, rides);
  }, [ready, line, rides]);
  useEffect(() => {
    if (!ready || view === "steps") return;
    scene.current?.setView(view, { focus: focusWalker.current });
    focusWalker.current = false;
  }, [ready, view]);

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
  const nameOf = (lv) => indoor.floors.find((f) => f.level === lv)?.name || (lv != null ? `Floor ${lv}` : "");
  const floorName = nameOf(level);
  // Same words as the steps: "the elevator" unless it has its own name.
  const rideText = ride && `Taking ${ride.name && ride.name.toLowerCase() !== ride.kind ? ride.name : `the ${ride.kind}`} ${ride.toFloor > ride.fromFloor ? "up" : "down"} to ${nameOf(ride.toFloor)}`;

  useEffect(() => {
    if (ready) scene.current?.arrive(arrived);
  }, [ready, arrived]);

  return (
    <div className={`map-body${stepsOnly ? " is-steps" : ""}`}>
      {stepsOnly ? null : (
        <div className="map-frame">
          <div ref={host} className="map-3d" tabIndex={0} role="application" aria-label={`${view === "building" ? `3D view of all of ${indoor.name}, with the way to ${room}` : `3D walk to ${room} in ${indoor.name}, following you`}. Drag to turn, scroll to zoom.`}>
            {ready ? null : <p className="map-3d-wait t-small t-muted">Loading 3D…</p>}
          </div>
          {rideText ? <div className="walk-ride"><p role="status">{rideText}</p></div> : null}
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
              {!stepsOnly && view === "follow" ? <Button size="sm" className="walk-where" onClick={whereAmI}>Where am I?</Button> : null}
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
            <Segmented label="View" options={[["follow", "Follow"], ["building", "Whole building"], ["steps", "Steps only"]]} value={view} onChange={pickView} />
          )}
        </div>
      </Card>
    </div>
  );
}
