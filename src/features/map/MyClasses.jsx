import { Button, TextLink } from "../../components/ui/index.jsx";
import { routeHref } from "../../shell/useRoute.js";
import { classWhen, classWhere, walkTo } from "./classLayer.js";
import { KINDS } from "./mySessions.js";
import { GAP_IDEAS_MIN, dayPlan, fillGap, freeText } from "./dayPlan.js";

const kindLabel = (k) => KINDS.find(([id]) => id === k)?.[1] || "Session";

/**
 * The map's default panel, top part: your day (or week). Classes from myBama and sessions you added, in time order.
 * Tap one to show its building. Sessions can be removed here.
 */
export function MyClasses({ week, indoor, spots, unplaced, range, onPick, onAdd, onRemove, ideas = [], onPlace }) {
  const rows = spots
    .flatMap((s) => s.classes.map((m) => ({ m, key: s.key, place: s.place })))
    .concat(unplaced.map((m) => ({ m, key: null, place: null })));
  const byMeeting = new Map(rows.map((r) => [r.m, r]));
  // #35: classes and sessions in time order, with the free time and the walk between them.
  const plan = dayPlan(rows.map((r) => r.m), (m) => byMeeting.get(m).place);
  const when = range === "today" ? "today" : "this week";
  return (
    <section className="map-section map-section--first" aria-label="Your day">
      <h2 className="t-title">{range === "today" ? "Your day" : "Your week"}</h2>
      {week.status === "notConnected" ? (
        <p className="t-small t-muted">
          See your classes here: <TextLink href={routeHref("profile")}>connect your UA account in Profile</TextLink>
        </p>
      ) : week.status === "signedOut" || week.status === "error" ? (
        <p className="t-small t-muted">
          {week.signedOut ? "myBama signed you out." : "Could not get your classes right now."} <TextLink href={routeHref("profile")}>Sign in again</TextLink>
        </p>
      ) : null}
      {week.stale ? <p className="t-small t-faint">Classes from your last myBama check.</p> : null}
      {week.status === "syllabus" ? (
        <p className="t-small t-faint">
          From your syllabi. For your myBama schedule, <TextLink href={routeHref("profile")}>connect your UA account</TextLink>
        </p>
      ) : null}
      {rows.length ? (
        <ul className="map-events">
          {plan.map((row) => {
            if (row.gap) return <GapRow key={`gap-${row.gap.date}-${row.gap.from}`} gap={row.gap} ideas={ideas} onPlace={onPlace} />;
            const m = row.stop;
            const { key } = byMeeting.get(m);
            const walk = walkTo(m, indoor);
            return (
            <li key={m.id || `${m.course}-${m.date}-${m.start}`}>
              <span className="t-label t-faint">
                {classWhen(m, range)}
                {m.session ? ` · ${kindLabel(m.kind)}` : ""}
              </span>
              {key ? (
                <button type="button" className="map-class-link t-heading" onClick={() => onPick(key)}>{classWhere(m)}</button>
              ) : (
                <span className="t-heading">{classWhere(m)}</span>
              )}
              {!key && !/online/i.test(m.building) ? <span className="t-small t-faint">Not on the map yet: we could not find this building.</span> : null}
              {walk.room ? <TextLink href={routeHref("map", [], { walk: walk.building, room: walk.room })}>{walk.label}</TextLink> : null}
              {m.session ? (
                <Button size="sm" variant="quiet" onClick={() => onRemove(m.id)} aria-label={`Remove ${m.title}`}>Remove</Button>
              ) : null}
            </li>
            );
          })}
        </ul>
      ) : week.status === "ready" || week.status === "syllabus" ? (
        <p className="t-small t-muted">Nothing on your schedule {when}.</p>
      ) : null}
      {week.noMeetingTime?.length ? (
        <p className="t-small t-muted">No set meeting time: {week.noMeetingTime.map((c) => `${c.course}${c.note ? ` (${c.note})` : ""}`).join(", ")}</p>
      ) : null}
      {week.status === "syllabus" && week.unknown?.length ? (
        <p className="t-small t-muted">We don't know where these meet yet: {week.unknown.join(", ")}. Add it on the course page.</p>
      ) : null}
      <div className="ui-chips">
        <Button size="sm" onClick={onAdd}>Add a session</Button>
      </div>
    </section>
  );
}

const IDEA_WORDS = { event: "", study: "Study at ", food: "Eat at " };

/** The free time between two classes (#35) and, when it is long enough, what fits in it (#36). */
function GapRow({ gap, ideas, onPlace }) {
  const fits = gap.minutes >= GAP_IDEAS_MIN ? fillGap(gap, ideas) : [];
  const next = gap.toPlace?.name;
  return (
    <li className="map-gap">
      <span className="t-small">
        <strong>Free for {freeText(gap.minutes)}.</strong>
        {gap.walk != null && next ? ` ${gap.walk} min walk to ${next}.` : ""}
      </span>
      {fits.length ? (
        <span className="t-small t-muted">
          Ideas:{" "}
          {fits.map((f, i) => (
            <span key={`${f.kind}-${f.name}`}>
              {i ? " · " : ""}
              <TextLink onClick={() => onPlace?.(f.place)}>{IDEA_WORDS[f.kind]}{f.name}</TextLink>
              {f.kind === "event" ? ` at ${classWhen({ start: f.start }, "today")}` : ""}
              {f.forYou ? " (for you)" : ""}, {f.walk} min away
            </span>
          ))}
        </span>
      ) : null}
    </li>
  );
}
