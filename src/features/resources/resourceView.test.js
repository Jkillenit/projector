import { describe, expect, it } from "vitest";
import resources from "../../demo/resources.json";
import { fuzzyFilter } from "../../lib/fuzzy.js";
import { addReport, checkedLabel, daysAgo, filterOf, lastConfirmed, noShowCount, searchText, signInNeeded, sourceName, stepsOf } from "./resourceView.js";

const find = (q) => fuzzyFilter(resources, q, searchText).map((r) => r.id);

describe("resource view", () => {
  it("shows placeholders instead of made-up facts", () => {
    expect(checkedLabel({ last_checked: "TODO verify" })).toBe("Checked [date]");
    expect(checkedLabel({ last_checked: "2026-10-28" })).toBe("Checked Oct 28");
    expect(sourceName({ source_url: "TODO verify" })).toBe("[source]");
    expect(sourceName({ source_url: "https://www.ua.edu/x" })).toBe("ua.edu");
  });

  it("reads sign in and steps from the data", () => {
    const bb = resources.find((r) => r.id === "blackboard");
    expect(signInNeeded(bb)).toBe(true);
    expect(stepsOf(bb)).toHaveLength(3);
    expect(filterOf({ category: "tutoring" })).toBe("study");
  });

  it("finds tutoring from 'tutor' and the writing center from a typo", () => {
    expect(find("tutor")).toContain("ingenuity-lab-tutoring");
    expect(find("writting")[0]).toBe("writing-center");
  });
});

describe("session reports (#7)", () => {
  const reports = [
    { resource_id: "lab", status: "happened", scheduled_days_ago: 9 },
    { resource_id: "lab", status: "did_not_happen", scheduled_days_ago: 2 },
    { resource_id: "lab", status: "happened", scheduled_days_ago: 6 },
    { resource_id: "other", status: "happened", scheduled_days_ago: 1 },
  ];
  it("finds the newest confirmed session for that resource only", () => {
    expect(lastConfirmed(reports, "lab").scheduled_days_ago).toBe(6);
    expect(lastConfirmed(reports, "none")).toBeNull();
  });
  it("counts no-shows for that resource only", () => {
    expect(noShowCount(reports, "lab")).toBe(1);
    expect(noShowCount(reports, "other")).toBe(0);
  });
  it("says how long ago in plain words", () => {
    expect(daysAgo(0)).toBe("today");
    expect(daysAgo(1)).toBe("yesterday");
    expect(daysAgo(9)).toBe("9 days ago");
  });
});

describe("wrong info reports (#12)", () => {
  const at = "2026-12-01";
  it("adds a report with the date, trimmed and cut to 300 characters", () => {
    const list = addReport([], { resourceId: "lab", field: "hours", note: "  closes at 5 now  " }, at);
    expect(list).toEqual([{ resourceId: "lab", field: "hours", note: "closes at 5 now", at }]);
    expect(addReport(list, { resourceId: "lab", field: "other", note: "x".repeat(400) }, at)[1].note).toHaveLength(300);
  });
  it("allows an empty note", () => {
    expect(addReport(undefined, { resourceId: "lab", field: "link" }, at)).toEqual([{ resourceId: "lab", field: "link", note: "", at }]);
  });
  it("adds nothing for a field it does not know", () => {
    const list = [{ resourceId: "lab", field: "hours", note: "", at }];
    expect(addReport(list, { resourceId: "lab", field: "price", note: "?" }, at)).toBe(list);
  });
});
