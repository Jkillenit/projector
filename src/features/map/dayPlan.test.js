import { describe, expect, it } from "vitest";
import { dayPlan, fillGap, freeText, walkMinutes } from "./dayPlan.js";

const A = { id: "a", name: "Lloyd Hall", c: [0, 0] };
const B = { id: "b", name: "Gordon Palmer Hall", c: [800, 0] }; // 800 m: a 10 minute walk
const LIB = { id: "lib", name: "Gorgas Library", c: [400, 0] };
const FAR = { id: "far", name: "Far Hall", c: [5000, 0] };
const at = { a: A, b: B };
const placeOf = (m) => at[m.where] || null;
const meet = (date, start, end, where) => ({ course: where, date, start, end, where });

describe("dayPlan (#35)", () => {
  it("puts stops in time order with the gap and the walk between them", () => {
    const plan = dayPlan([meet("2026-12-01", "14:00", "15:15", "b"), meet("2026-12-01", "11:00", "12:15", "a")], placeOf);
    expect(plan.map((r) => (r.stop ? r.stop.start : `gap ${r.gap.minutes} walk ${r.gap.walk}`))).toEqual(["11:00", "gap 105 walk 10", "14:00"]);
    expect(plan[1].gap).toMatchObject({ date: "2026-12-01", from: "12:15", to: "14:00", fromPlace: A, toPlace: B });
  });
  it("has no gap across days, between classes that touch or overlap, or after a class with no end", () => {
    const plan = dayPlan([
      meet("2026-12-01", "09:00", "10:00", "a"),
      meet("2026-12-01", "10:00", "11:00", "b"),
      meet("2026-12-01", "10:30", "12:00", "a"),
      meet("2026-12-02", "09:00", null, "a"),
      meet("2026-12-02", "13:00", "14:00", "b"),
    ], placeOf);
    expect(plan.filter((r) => r.gap)).toHaveLength(0);
  });
  it("knows the gap but not the walk when a class is online", () => {
    const [, row] = dayPlan([meet("2026-12-01", "09:00", "09:50", "online"), meet("2026-12-01", "11:00", "11:50", "b")], placeOf);
    expect(row.gap).toMatchObject({ minutes: 70, walk: null });
  });
  it("walks 80 meters a minute, at least one minute", () => {
    expect(walkMinutes(A, B)).toBe(10);
    expect(walkMinutes(A, A)).toBe(1);
    expect(walkMinutes(A, null)).toBeNull();
  });
  it("says the free time in plain words", () => {
    expect(freeText(50)).toBe("50 min");
    expect(freeText(60)).toBe("1 hr");
    expect(freeText(105)).toBe("1 hr 45 min");
  });
});

describe("fillGap (#36)", () => {
  const gap = { date: "2026-12-01", from: "12:15", to: "14:00", minutes: 105, fromPlace: A, toPlace: B };
  const study = { kind: "study", name: "Gorgas Library", place: LIB };
  it("suggests one of each kind that fits: an event, then a study spot, then food", () => {
    const ideas = fillGap(gap, [
      { kind: "food", name: "Far Dining", place: FAR },
      { kind: "food", name: "Near Dining", place: A },
      study,
      { kind: "event", name: "Resume Review", place: LIB, date: "2026-12-01", start: "13:00", end: "15:00" },
    ]);
    expect(ideas.map((i) => i.name)).toEqual(["Resume Review", "Gorgas Library", "Near Dining"]);
    expect(ideas[1].walk).toBe(5);
  });
  it("drops what does not leave 15 minutes there after both walks", () => {
    expect(fillGap({ ...gap, from: "13:35", minutes: 25 }, [study])).toHaveLength(1); // 5 min there, 5 to class: exactly 15 left
    expect(fillGap({ ...gap, from: "13:40", minutes: 20 }, [study])).toEqual([]); // 10 left
    expect(fillGap(gap, [{ kind: "food", name: "Far Dining", place: FAR }])).toEqual([]);
  });
  it("drops events on another day or outside the time you can be there", () => {
    const ev = (date, start, end) => ({ kind: "event", name: "E", place: LIB, date, start, end });
    expect(fillGap(gap, [ev("2026-12-02", "13:00", "14:00")])).toEqual([]);
    expect(fillGap(gap, [ev("2026-12-01", "13:50", "15:00")])).toEqual([]); // you have to leave at 13:55
    expect(fillGap(gap, [ev("2026-12-01", "10:00", "12:25")])).toEqual([]); // over before you get there
  });
  it("puts events that match your interests first", () => {
    const ideas = fillGap(gap, [
      { kind: "event", name: "Plain", place: LIB, date: gap.date, start: "12:30", end: "13:30" },
      { kind: "event", name: "For you", place: LIB, date: gap.date, start: "12:30", end: "13:30", forYou: true },
    ]);
    expect(ideas[0].name).toBe("For you");
  });
  it("needs a place to walk from", () => {
    expect(fillGap({ ...gap, fromPlace: null, toPlace: null }, [study])).toEqual([]);
  });
});
