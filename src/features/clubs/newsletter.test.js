import { describe, expect, it } from "vitest";
import { prepareSend } from "../connections/sendGuard.js";
import { isSubscribed, subscribeAction, toggleSubscription } from "./newsletter.js";

const club = { id: "c1", name: "Midnight Coders" };

describe("newsletter", () => {
  it("needs an email", () => {
    expect(subscribeAction(club, { email: "" })).toBeNull();
  });

  it("sends the email, plus phone only when set", () => {
    expect(subscribeAction(club, { email: "a@crimson.ua.edu" }).payload).toEqual({ email: "a@crimson.ua.edu" });
    const a = subscribeAction(club, { email: "a@crimson.ua.edu", phone: "205-555-0142" });
    expect(prepareSend(a).sent).toEqual(["email: a@crimson.ua.edu", "phone: 205-555-0142"]);
  });

  it("subscribes and unsubscribes without duplicates", () => {
    const on = toggleSubscription({ subscriptions: ["c1"] }, "c1", true);
    expect(on).toEqual(["c1"]);
    expect(isSubscribed({ subscriptions: on }, "c1")).toBe(true);
    expect(toggleSubscription({ subscriptions: on }, "c1", false)).toEqual([]);
    expect(isSubscribed({}, "c1")).toBe(false);
  });
});
