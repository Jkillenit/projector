// Pure: the follow camera behind the walker, and which walls would hide the walker from it. Does not import three.

/** Meters behind and above the walker the camera sits, and how far past the walker it looks. */
export const CHASE = { back: 6, up: 7, ahead: 2 }; // steep enough to see into rooms over 3 m walls
const CHEST = 1.2; // the camera looks at this height over the floor

/** Camera place and look point for a pose from poseAt: { position: [x, y, z], target: [x, y, z] }. zoom scales the distance (scroll or pinch). */
export function chasePose({ at: [x, y, z], heading }, { back, up, ahead } = CHASE, zoom = 1) {
  const [dx, dz] = [Math.cos(heading), Math.sin(heading)];
  return { position: [x - dx * back * zoom, y + up * zoom, z - dz * back * zoom], target: [x + dx * ahead, y + CHEST, z + dz * ahead] };
}

const side = (a, b, p) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));

/** Indexes of the wall runs ({ a, b } in campus [x, z]) that cross the line from the camera to the walker, seen from above. */
export function blocking(runs, from, to) {
  const [p, q] = [[from[0], from[2]], [to[0], to[2]]];
  const hit = new Set();
  runs.forEach(({ a, b }, i) => {
    if (side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0) hit.add(i);
  });
  return hit;
}
