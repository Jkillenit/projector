# Realistic Building Walkthrough Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the floating slabs, low gray walls, green tube and ball in the 3D walk with a real looking building interior: full height walls with doorways, furnished rooms, stairwells and an elevator. A person walks the route in a follow camera, and a "Whole building" 3D view is one tap away for anyone who gets lost.

**Architecture:** New pure modules (walls, furniture, walker pose, chase camera) are tested without three, the same way `walkPath.js` and `extrude.js` are now. A new `walkScene.js` takes over `setup()` from `Walkthrough.jsx` and builds each floor as a `THREE.Group`, so the same meshes serve both views. The follow view uses real floor heights. The whole building view moves the floor groups apart (`SPREAD`). `Walkthrough.jsx` keeps its React state, step list, steps only view and controls.

**Tech Stack:** React 18, three 0.187 (`three/addons`: GLTFLoader, BufferGeometryUtils, SkeletonUtils), Vitest. No new npm packages (rule 8).

**Spec:** This came from Jack's request on 2026-12-01, with a screenshot of the current walk view: *"it should be a much more realistic picture … build out a walkthrough of the building and its layout, add in a real person walking through instead of the green line, rooms, and don't neglect the 3D view as well if people are lost."* The existing scope in `docs/map-3d/scope.md` and the format in `docs/map-3d/indoor-format.md` still apply.

## Global Constraints

- No new npm packages. three addons are fine (rule 8).
- No outside calls at runtime. Everything is bundled (rule 5).
- Real floor plans, indoor files and photos never go in git (rule 14). Only Demo Hall is committed.
- Pure logic does not import `three` and has tests (rule 9). Files go in `src/features/map/three/` or `src/features/map/indoor/`.
- Plain words in UI copy and steps, short sentences (rule 12).
- Steps only keeps working with no WebGL. Reduced motion means no walking animation and no camera glides: jump from step to step.
- Colors come from tokens via `token()`, and `theme()` recolors every new material.
- Run tests in PowerShell: `npm test`, then `npm run build`. Bash's lowercase `c:` path makes 2 tests fail falsely.
- Work on branch `story/realistic-walk`. Open a PR and merge it yourself once test and build pass.

## Decision: the person

Use a **CC0 rigged, animated character** in one GLB, with clips named `Idle` and `Walk` (for example from Quaternius's CC0 character packs). Commit it as `src/features/map/three/assets/walker.glb` with `walker-LICENSE.txt` next to it. Import it with Vite `?inline` so it is a data URL. That way `GLTFLoader` never fetches a `file://` URL, which fails under Electron's `loadFile`. If it fails to load, the walk falls back to today's ball marker. **Jack to confirm the asset before Task 5.** The other choice is a figure built in code from capsules: no asset, but it looks like a toy.

## Review Focus

1. **A single floor route** (Demo Hall door to Room 101) has no floor change. Expect no transition card and no floor tween.
2. **Step free (elevator) routes**: the walker gets into the elevator and comes out on the right floor, and the card says "Elevator", not "Stairs".
3. **Live mode buildings with no `kind` and no link `outline`**: they must still render. Unknown rooms get furniture by size, and links get a sign post. No crash.
4. **Rooms that are not rectangles** (L shapes from a traced plan): no desk may sit outside the room or in its doorway.
5. **Dark mode while the walk is open**: walls, floors, furniture, plaques and the "You are here" pin recolor from tokens with no reload.

---

### Task 1: Walls with doorways (pure)

**Files:**
- Create: `src/features/map/three/walls.js`
- Test: `src/features/map/three/walls.test.js`

**Interfaces:**
- Consumes: floor objects from the indoor format (`outline`, `rooms[].outline`, `rooms[].door`, `entrances[].at`, `links[].outline`, `links[].door`).
- Produces: `wallRuns(floor) -> [{ a: [x,y], b: [x,y], kind: "outer" | "inner" }]` in plan meters, with no duplicates and gaps cut at doors. Also `DOOR = { room: 1.0, entrance: 1.8 }`.

Algorithm (the signature does not pin it down): collect edges from the floor outline (`outer`), every room outline and every link outline (`inner`). Split each edge at any other edge's corner that lies on it, within 1 cm. Drop duplicate segments, with endpoints rounded to 1 cm and direction ignored; `outer` wins a tie. Then, for each room door or link door within 0.3 m of a run, remove the stretch `DOOR.room` wide centered on it. Do the same for each entrance on an `outer` run, `DOOR.entrance` wide.

- [ ] **Step 1: Write failing tests**
  - `two rooms sharing a wall give one run there`: Demo Hall floor 1, rooms 103 and 104 share `x=18`. Expect exactly one run covering `[18,14]–[18,24]`.
  - `room edge on the outline is outer, not doubled`: room 101's top edge `[6,0]–[20,0]` is on the outline. Expect it once, kind `outer`.
  - `a room door cuts a 1 m gap`: room 101's door `[13,10]`. Expect runs `[6,10]–[12.5,10]` and `[13.5,10]–[20,10]`, and nothing between 12.5 and 13.5.
  - `an entrance cuts a 1.8 m gap in the outer wall`: north door `[24,0]`. Expect no run covering `[23.1..24.9, 0]`.
  - `no outline links still work`: a floor whose links have no `outline` returns runs and does not throw.
- [ ] **Step 2:** Run `npx vitest run src/features/map/three/walls.test.js`. Expect FAIL (module not found).
- [ ] **Step 3:** Implement `wallRuns(floor)` and `DOOR`.
- [ ] **Step 4:** Run the same command. Expect PASS.
- [ ] **Step 5:** Commit: `Walls with doorways from the indoor plan`.

### Task 2: Room kinds, link outlines and furniture (pure + format)

**Files:**
- Create: `src/features/map/three/furnish.js`, `src/features/map/three/furnish.test.js`
- Modify: `src/features/map/indoor/indoorData.js` (`checkIndoor`), `src/features/map/indoor/indoorData.test.js`
- Modify: `src/demo/indoor/demo-hall.indoor.json`
- Modify: `docs/map-3d/indoor-format.md` (Room and Link tables)

**Interfaces:**
- Produces: `ROOM_KINDS = ["classroom", "lecture", "lab", "office", "restroom", "storage"]`. `furnish(room) -> [{ type: "desk" | "chair" | "lectern" | "board" | "table" | "sink", at: [x,y], heading: radians }]`. `kindOf(room) -> kind`: when `kind` is missing, a room of 30 m² or more is a classroom and a smaller one is an office.
- Format additions, all optional: `room.kind` (one of `ROOM_KINDS`), `link.outline` (ring, the stairwell or elevator shaft) and `link.door` (point, where the hall meets it).

Classroom and lecture layout: the front is the room edge whose midpoint is farthest from the door. The board goes on the front wall and the lectern 1 m in from it. Desk rows run parallel to the front, from 2.5 m back, with a row pitch of 1.2 m (lecture: 1.0 m) and a desk pitch of 0.9 m along each row. Each desk has a chair 0.5 m behind it, and both face the front. Keep only the desks inside `insetRing(outline, 0.6)` and more than 1.2 m from the door. A lab gets 2 m × 1 m tables, an office one desk and chair, a restroom sinks along the wall opposite the door, and storage nothing.

- [ ] **Step 1: Write failing tests**
  - `classroom desks face the wall away from the door`: Room 216 (door on `y=14`). Every desk heading points toward `y=24`.
  - `no furniture outside the room or in the doorway`: an L shaped room `[[0,0],[10,0],[10,4],[4,4],[4,10],[0,10]]` with its door at `[2,10]`. Every `at` is `inRing` of the outline, and every one is more than 1.2 m from the door.
  - `kindOf defaults by size`: a 6×4 room with no kind gives `office`, and 14×10 gives `classroom`.
  - `checkIndoor flags an unknown kind`: `kind: "gym"` gives the problem `Room 101 has an unknown kind: gym`.
  - `checkIndoor flags a bad link outline`: `outline: [[0,0],[1,1]]` gives `Stairs A has a bad outline on Floor 1`.
- [ ] **Step 2:** Run `npx vitest run src/features/map/three/furnish.test.js src/features/map/indoor/indoorData.test.js`. Expect FAIL.
- [ ] **Step 3:** Implement `furnish`, `kindOf`, `ROOM_KINDS`, and the two checker rules. Give Demo Hall kinds: 101 lab, 102 classroom, 103 office, 104 lecture, 105 restroom, and 210 to 218 classrooms. Give stairs A on both floors `outline [[0,0],[5,0],[5,10],[0,10]]` and door `[4,10]`, 2 m off its walk point `[4,12]`. Give the elevator `outline [[43,14],[47,14],[47,17],[43,17]]` and door `[44,14]`, 2 m off `[44,12]`. Rooms start at x=6 and end at x=42, so nothing overlaps. `checkIndoor(demoHall).ok` must stay true.
- [ ] **Step 4:** Run the same command, plus the full `npm test`. Expect PASS, and the route and steps tests unchanged.
- [ ] **Step 5:** Update the two format tables. Commit: `Room kinds, stairwells and furniture layout`.

### Task 3: Walker pose and floor transitions (pure)

**Files:**
- Modify: `src/features/map/three/walkPath.js`, `src/features/map/three/walkPath.test.js`

**Interfaces:**
- Changes: `floorY(level, indoor, spread = SPREAD)`, `to3d(at, level, indoor, lift = 0, spread = SPREAD)`, `walkLine(route, steps, indoor, spread = SPREAD)`. The defaults keep today's callers working. The line also carries `floors: [level per point]`.
- Produces: `poseAt(line, s) -> { at: [x,y,z], heading: radians, floor: level }`. The heading looks 0.8 m ahead along the line, so turns are smooth, and stays the same on vertical stretches. `transitions(route, line) -> [{ kind: "stairs" | "elevator", name, fromFloor, toFloor, s0, s1 }]`, one for each run of floor changes.
- Walk lines for the follow view use `spread = 1` and `LIFT = 0` (feet on the floor).

- [ ] **Step 1: Write failing tests**
  - `poseAt heading follows the hall`: on a line going +x, the heading is `atan2(dz, dx) = 0`.
  - `poseAt heading is smooth at a turn`: at 0.4 m before a 90° corner, the heading is strictly between 0 and π/2.
  - `transitions finds the stairs`: Demo Hall north door to 216 gives one `{ kind: "stairs", name: "Stairs A", fromFloor: 1, toFloor: 2 }` with `s0 < s1`.
  - `transitions is empty on one floor`: north door to 101 gives `[]`.
  - `spread 1 puts floor 2 one floor height up`: `floorY(2, demoHall, 1) === 4`.
- [ ] **Step 2:** Run `npx vitest run src/features/map/three/walkPath.test.js`. Expect the new tests to fail and the old ones to pass.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run it again. Expect PASS.
- [ ] **Step 5:** Commit: `Walker pose and stair and elevator transitions`.

### Task 4: Chase camera and see-through walls (pure)

**Files:**
- Create: `src/features/map/three/chase.js`, `src/features/map/three/chase.test.js`

**Interfaces:**
- Consumes: `poseAt` output (Task 3), `wallRuns` output converted to campus meters (Task 1).
- Produces: `CHASE = { back: 7, up: 5.5, ahead: 2 }`. `chasePose(pose, opts = CHASE) -> { position: [x,y,z], target: [x,y,z] }`: the camera sits behind the heading and above, and looks at a point `ahead` m in front of the walker at chest height (1.2 m). `blocking(runs, from, to) -> Set<index>` lists the runs whose 2D segment crosses the camera to walker segment in plan view. Those walls fade.

- [ ] **Step 1: Write failing tests**
  - `camera sits behind the walker`: pose at `[0,0,0]` with heading 0 gives a position x of `-7`, y of `5.5`, and a target x of `2`.
  - `a wall between camera and walker is blocking`: the run `[-3,-5]–[-3,5]` with the camera at x=-7 and the walker at x=0 is in the set.
  - `a wall beside the path is not blocking`: the run `[-5,2]–[0,2]` is not in the set.
- [ ] **Step 2:** Run `npx vitest run src/features/map/three/chase.test.js`. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run it again. Expect PASS.
- [ ] **Step 5:** Commit: `Chase camera math`.

### Task 5: The person (three, needs WebGL)

**Files:**
- Add: `src/features/map/three/assets/walker.glb`, `src/features/map/three/assets/walker-LICENSE.txt`
- Create: `src/features/map/three/walker.js`

**Interfaces:**
- Produces: `loadWalker(three) -> Promise<{ object: THREE.Group, walk(on: boolean), update(dt: seconds, speed: m/s), dispose() }>`. It rejects if the GLB fails. `object` is about 1.75 m tall with its feet at y=0 and faces +x at rotation 0, to match the `poseAt` heading. `walk(true)` crossfades Idle to Walk over 0.25 s. `update` sets the Walk clip's `timeScale = speed / WALK_CLIP_SPEED`, so the feet do not slide.
- `loadThree()` in `stage.js` also returns `GLTFLoader`, but only when it is asked: `loadThree({ gltf: true })`, so Campus3D stays the same size.

- [ ] **Step 1:** Pick the asset. Check that its license file says CC0, that it has `Idle` and `Walk` clips, and that it is under 3 MB. Save both files.
- [ ] **Step 2:** Implement `walker.js` with `import url from "./assets/walker.glb?inline"`, `GLTFLoader.parseAsync` on the decoded data URL (or `loadAsync(url)`), and an `AnimationMixer`. Measure `WALK_CLIP_SPEED` (m/s the clip's stride covers) once by eye and write it in as a constant with a one line comment.
- [ ] **Step 3:** Run `npm run build`. Expect the GLB inlined in the lazy walkthrough chunk, not the main chunk. Check `dist/assets/*.js` sizes.
- [ ] **Step 4:** Run `npm run electron:dev` and open the walk. Expect the walker to show (this proves no `file://` fetch). If it fails, the ball fallback shows and the console has one error.
- [ ] **Step 5:** Commit: `A person to walk the route (CC0 character)`.

### Task 6: The building interior scene

**Files:**
- Create: `src/features/map/three/walkScene.js` (takes over `setup()` from `Walkthrough.jsx`)
- Modify: `src/features/map/three/textures.js` (add `carpet` and `tile` to `PAINT`, and `carpet: 4, tile: 2` to `TILE`)
- Modify: `src/features/map/three/Walkthrough.jsx` (import `setup` from `walkScene.js`, and delete the old one)

**Interfaces:**
- Consumes: `wallRuns`, `DOOR` (Task 1), `furnish`, `kindOf` (Task 2), `floorY`, `walkLine`, `poseAt`, `transitions` (Task 3), `chasePose`, `blocking` (Task 4), `loadWalker` (Task 5).
- Produces: `setup(three, host, { indoor, roomId }) -> { setLine(line), goTo(s, done), arrive(on), setView("follow" | "building"), whereAmI(), dispose() }`. The first four keep today's meaning.

What each floor `Group` holds:
- **Floor:** tile in halls, carpet in rooms, and the slab is 0.3 m thick.
- **Walls:** `wallRuns` as boxes 3.0 m tall and 0.15 m thick. Inner walls use `--surface`, merged per floor with `BufferGeometryUtils.mergeGeometries`. Outer runs are split into a solid base (0 to 1 m), a glass band (1 to 2.4 m, `MeshPhysicalMaterial`, transmission or opacity 0.3) and a solid top. Each wall material gets its own clone per run index group, so `blocking()` can fade single runs: give the 8 or so runs nearest the camera their own mesh, and keep the rest merged.
- **Doors:** a frame at each room door, with the leaf shut, except the goal room's, which is open at 80°. Entrances get glass double doors.
- **Plaques:** a 0.3 × 0.2 m canvas texture plane beside each room door at 1.5 m, with the room number, or a restroom symbol for `restroom`.
- **Furniture:** one `InstancedMesh` per `type` per floor. Each type is made of a few boxes and cylinders (a desk is a top plus legs, a chair is a seat plus back), with colors from tokens.
- **Stairwell:** a `link.outline` box with a real flight of steps (0.18 m risers, 0.28 m treads) going up to the next floor and a door at `link.door`. **Elevator:** a shaft box with sliding doors at `link.door`. A link with no outline gets a sign post.
- **Landmarks:** a prop picked by the name matching `/vending/`, `/trophy/` or `/fountain|water/`, and anything else gets a small sign. Labels stay as `CSS2DObject`.
- **Goal room:** an accent floor glow (emissive `--accent` at 0.25) and the `walk-goal` label as today.
- **Outside the entrance:** an 8 m concrete apron with the `concrete` texture. The walk starts 2 m outside the door.

- [ ] **Step 1:** Move `setup()` into `walkScene.js` unchanged and import it in `Walkthrough.jsx`. Run `npm test` and `npm run build`. Expect PASS. Commit: `Move walk scene to its own file`.
- [ ] **Step 2:** Build the floors as above, replacing slabs, low walls, the tube and the ball. Keep a thin route line on the floor ahead of the walker (0.15 m wide, `--support-fill`, 50% opacity) so the next turn shows, and drop the walked part.
- [ ] **Step 3:** Add the walker from `loadWalker`. On a reject, use today's ball. `goTo` moves it with `poseAt` at `WALK_SPEED = 2.2` m/s (today's `SPEED = 9` was for a ball) and `ms` capped at 6000 per step. `walk(true)` while moving, `walk(false)` when it stops.
- [ ] **Step 4:** Add `theme()` coverage. Every new material is recolored there and disposed in `dispose()`.
- [ ] **Step 5:** Run `npm test` and `npm run build`. Expect PASS. Then do the visual check with the `run` skill: Demo mode, Map, a class in 216, "Walk me there". Save screenshots to `docs/screenshots/walk-follow.png`.
- [ ] **Step 6:** Commit: `Real walls, rooms, stairs and a person in the walk`.

### Task 7: Follow view, whole building view, and "Where am I?"

**Files:**
- Modify: `src/features/map/three/walkScene.js`, `src/features/map/three/Walkthrough.jsx`, `src/styles/ui.css` (walk section)

**Interfaces:**
- Consumes: `setView`, `whereAmI` from Task 6.
- UI: the View `Segmented` becomes `[["follow","Follow"],["building","Whole building"],["steps","Steps only"]]`, saved under `studyHub.v2.prefs.walkView`. Read the old `walkStepsOnly` key once, so an old `true` becomes `"steps"`. Add a `Where am I?` button in `.walk-controls` while in Follow.

Behavior:
- **Follow:** floors at `spread = 1`. Only the walker's floor is visible, plus the floor below at 0.15 opacity once you are upstairs. The camera follows `chasePose` with a smoothing lerp of 0.12 per frame. Walls that are `blocking` fade to 0.15 opacity over 150 ms. OrbitControls stay on: a drag turns the camera, and it eases back behind the walker 2 s after the drag ends.
- **Transitions:** when the walker reaches a `transitions[i].s0`, it walks into the stairwell or elevator door. The scene dims (a CSS overlay at opacity 0.6, 300 ms) with a card saying "Taking Stairs A up to Floor 2" (the step's text). Then the walker shows at `s1` on the new floor and the scene comes back.
- **Whole building:** the floor groups tween from `spread 1` to `SPREAD` (600 ms, `ease` from `camera.js`) and the camera frames the whole stack, as `setup()` does today. The walker stays on its floor with a pulsing "You are here" label (reuse `.map-3d-label.is-on`). The walker's floor is at full opacity and the others at 0.35. Every room label on the walker's floor shows, thinned with `thinLabels` from `labels.js`. A north arrow label sits at the stack's corner. Play still works here: the walker walks with the camera fixed.
- **Where am I?** switches to Whole building and centers on the walker. Picking "Follow" goes back.
- **Reduced motion:** no tweens, fades or walk clip. The walker jumps to each step end, and the camera cuts.

- [ ] **Step 1:** Implement `setView`, `whereAmI`, the transition card and the prefs migration.
- [ ] **Step 2:** Add a test to `src/features/map/three/walkPath.test.js` or a new `walkView.test.js` for the pure prefs migration `viewFrom(prefs) -> "follow" | "building" | "steps"`: an old `walkStepsOnly: true` gives `"steps"`, nothing saved gives `"follow"`, and a bad value gives `"follow"`.
- [ ] **Step 3:** Run `npm test` and `npm run build`. Expect PASS.
- [ ] **Step 4:** Visual check with the `run` skill, at desktop and at a 390 px width, in light and dark mode. Check every Review Focus item by hand: 101 (one floor), 216 with Step free on (elevator), and a theme flip mid walk. Save `docs/screenshots/walk-building.png`.
- [ ] **Step 5:** Commit: `Follow and whole building views, with Where am I`.

### Task 8: Speed, quality tiers and accessibility pass

**Files:**
- Modify: `src/features/map/three/walkScene.js`, `src/features/map/three/Walkthrough.jsx`

- [ ] **Step 1:** Shadows only on the High tier (`stage.shadows`): the walker and furniture cast them, and floors take them. Low tier: no glass transmission (plain opacity), and no plaques past 25 m from the camera.
- [ ] **Step 2:** Open the walk with `?perf` (the readout from #129). Target: a median draw under 8 ms on the dev laptop on High. If it is over, merge more and cut the instanced chair detail.
- [ ] **Step 3:** `aria-label` on `.map-3d` names the view: "3D walk to Room 216, following you" / "3D view of the whole building". The transition card text goes to the existing `aria-live` region. Esc still closes. The tab order is unchanged.
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expect PASS. Commit: `Walk: quality tiers and accessibility`.

### Task 9: Docs and the demo script

**Files:**
- Modify: `DEMO.md` (the walk to class part), `docs/map-3d/indoor-format.md` (already touched in Task 2: check the example), `README.md` if it shows the old screenshot

- [ ] **Step 1:** Rewrite the DEMO.md walk steps: open the walk, Start walking (Follow), Where am I?, Step free, Steps only.
- [ ] **Step 2:** Run `npm test` and `npm run build` in PowerShell. Expect PASS.
- [ ] **Step 3:** Commit, push `story/realistic-walk`, open a PR with the screenshots, and merge it after the checks pass.

---

**Skipped on purpose (YAGNI):** a speed control, a first person camera, ceilings and lights, live indoor "you are here" (out of scope in `scope.md`), and textures or windows on the building's outside walls.
