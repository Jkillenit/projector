import { describe, expect, it } from "vitest";
import { floorY, fromOutside, pointAt, poseAt, throughShafts, to3d, transitions, walkLine, SPREAD } from "./walkPath.js";
import { toCampus } from "../indoor/indoorData.js";
import { buildGraph, route } from "../indoor/route.js";
import { steps } from "../indoor/steps.js";
import demoHall from "../../../demo/indoor/demo-hall.indoor.json";

const graph = buildGraph(demoHall);
const lineTo = (room, opts) => {
  const r = route(graph, undefined, room, opts);
  return { r, s: steps(r, demoHall), line: walkLine(r, steps(r, demoHall), demoHall) };
};

describe("floorY", () => {
  it("puts the lowest floor at 0 and pulls the others apart", () => {
    expect(floorY(1, demoHall)).toBe(0);
    expect(floorY(2, demoHall)).toBe(demoHall.floorHeight * SPREAD);
  });
});

describe("to3d", () => {
  it("places plan points on campus, with the map's y as 3D z", () => {
    const [ox, oy] = demoHall.origin;
    expect(to3d([3, 4], 2, demoHall, 0.5)).toEqual([ox + 3, floorY(2, demoHall) + 0.5, oy + 4]);
  });
});

describe("walkLine", () => {
  it("measures the route and where each step ends", () => {
    const { r, s, line } = lineTo("104");
    expect(line.points).toHaveLength(r.points.length);
    expect(line.total).toBeCloseTo(r.meters); // same floor: the 3D line is as long as the walk
    expect(line.stepEnds).toHaveLength(s.length);
    expect(line.stepEnds[0]).toBe(0); // "Go in the North door."
    expect(line.stepEnds.at(-1)).toBeCloseTo(line.total);
    for (let i = 1; i < line.stepEnds.length; i++) expect(line.stepEnds[i]).toBeGreaterThanOrEqual(line.stepEnds[i - 1]);
  });

  it("climbs between floors on a route that changes floors", () => {
    const { line } = lineTo("216");
    expect(line.total).toBeGreaterThan(lineTo("216").r.meters);
    expect(Math.max(...line.points.map((p) => p[1]))).toBeCloseTo(floorY(2, demoHall) + 0.6);
  });
});

describe("pointAt", () => {
  const line = { points: [[0, 0, 0], [10, 0, 0], [10, 6, 0]], at: [0, 10, 16], total: 16 };
  it("walks along the line", () => {
    expect(pointAt(line, 5)).toEqual([5, 0, 0]);
    expect(pointAt(line, 13)).toEqual([10, 3, 0]);
  });
  it("stays on the line at the ends", () => {
    expect(pointAt(line, -2)).toEqual([0, 0, 0]);
    expect(pointAt(line, 99)).toEqual([10, 6, 0]);
  });
});

describe("floorY spread", () => {
  it("spread 1 puts floor 2 one floor height up", () => {
    expect(floorY(2, demoHall, 1)).toBe(4);
  });
  it("walkLine takes spread and lift, and knows each point's floor", () => {
    const r = route(graph, undefined, "216");
    const line = walkLine(r, steps(r, demoHall), demoHall, 1, 0);
    expect(Math.max(...line.points.map((p) => p[1]))).toBe(4);
    expect(line.floors).toEqual(r.points.map((p) => p.floor));
  });
});

describe("poseAt", () => {
  const corner = { points: [[0, 0, 0], [10, 0, 0], [10, 0, 10]], at: [0, 10, 20], total: 20, floors: [1, 1, 1] };
  it("heading follows the hall", () => {
    expect(poseAt(corner, 3).heading).toBeCloseTo(0);
    expect(poseAt(corner, 15).heading).toBeCloseTo(Math.PI / 2);
  });
  it("heading is smooth at a turn", () => {
    const { heading } = poseAt(corner, 9.6);
    expect(heading).toBeGreaterThan(0);
    expect(heading).toBeLessThan(Math.PI / 2);
  });
  it("keeps its heading on a climb", () => {
    const climb = { points: [[0, 0, 0], [5, 0, 0], [5, 4, 0], [5, 4, 5]], at: [0, 5, 9, 14], total: 14, floors: [1, 1, 2, 2] };
    expect(poseAt(climb, 7).heading).toBeCloseTo(0);
    expect(poseAt(climb, 7).floor).toBe(1);
    expect(poseAt(climb, 12).floor).toBe(2);
    expect(poseAt(climb, 99)).toMatchObject({ at: [5, 4, 5], floor: 2 });
    expect(poseAt(climb, 99).heading).toBeCloseTo(Math.PI / 2);
  });
});

describe("transitions", () => {
  it("finds the stairs", () => {
    const r = route(graph, undefined, "216");
    const line = walkLine(r, steps(r, demoHall), demoHall, 1, 0);
    const [t, ...more] = transitions(r, line);
    expect(more).toEqual([]);
    expect(t).toMatchObject({ kind: "stairs", name: "Stairs A", fromFloor: 1, toFloor: 2 });
    expect(t.s0).toBeLessThan(t.s1);
  });
  it("finds the elevator on a step free route", () => {
    const r = route(graph, undefined, "216", { stepFree: true });
    const line = walkLine(r, steps(r, demoHall), demoHall, 1, 0);
    expect(transitions(r, line)).toMatchObject([{ kind: "elevator", fromFloor: 1, toFloor: 2 }]);
  });
  it("is empty on one floor", () => {
    const r = route(graph, undefined, "101");
    expect(transitions(r, walkLine(r, steps(r, demoHall), demoHall))).toEqual([]);
  });
});

describe("fromOutside", () => {
  const line = { points: [[0, 0, 0], [0, 0, 10]], floors: [1, 1], at: [0, 10], total: 10, stepEnds: [0, 10] };
  it("starts the walk outside the door, facing in", () => {
    const out = fromOutside(line, 2);
    expect(out.points).toEqual([[0, 0, -2], [0, 0, 0], [0, 0, 10]]);
    expect(out.floors).toEqual([1, 1, 1]);
    expect(out.at).toEqual([0, 2, 12]);
    expect(out.total).toBe(12);
    expect(out.stepEnds).toEqual([2, 12]); // "Go in the door" ends at the door
  });
  it("leaves a one point line alone", () => {
    const one = { points: [[1, 0, 1]], floors: [1], at: [0], total: 0, stepEnds: [0] };
    expect(fromOutside(one, 2)).toBe(one);
  });
});

describe("throughShafts", () => {
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
  it("walks in the stairwell door to the middle of the shaft, and out again upstairs", () => {
    const r = route(graph, undefined, "216");
    const r2 = throughShafts(r, demoHall);
    for (const p of r.points) expect(r2.points).toContain(p); // the steps find their points by identity
    const added = r2.points.filter((p) => !r.points.includes(p)).map((p) => [p.floor, p.at]);
    expect(added).toEqual([[1, [4, 10]], [1, [2.5, 5]], [2, [2.5, 5]], [2, [4, 10]]]);
  });

  it("the ride starts and ends inside the shaft", () => {
    const r2 = throughShafts(route(graph, undefined, "216", { stepFree: true }), demoHall);
    const line = walkLine(r2, steps(r2, demoHall), demoHall, 1, 0);
    const [ride] = transitions(r2, line);
    expect(ride).toMatchObject({ kind: "elevator", fromFloor: 1, toFloor: 2 });
    const [x, , z] = pointAt(line, ride.s0);
    const [mx, mz] = toCampus([45, 15.5], demoHall);
    expect(near([x, z], [mx, mz])).toBe(true);
  });

  it("leaves a route alone when its links have no shaft", () => {
    const bare = { ...demoHall, floors: demoHall.floors.map((f) => ({ ...f, links: f.links.map(({ outline, door, ...l }) => l) })) };
    const r = route(buildGraph(bare), undefined, "216");
    expect(throughShafts(r, bare).points).toEqual(r.points);
  });
});
