// Pure: your day in order with the gaps between classes (#35), and ideas that fit a gap (#36).

export const WALK_M_PER_MIN = 80; // a straight-line walk: good enough on campus
export const GAP_IDEAS_MIN = 30; // gaps this long get ideas
const MIN_STAY = 15; // an idea has to leave this many minutes there
const KIND_ORDER = ["event", "study", "food"];

const mins = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Minutes to walk between two places ({ c: [x, y] } in meters), at least 1, or null if either is unknown. */
export function walkMinutes(a, b) {
  if (!a?.c || !b?.c) return null;
  return Math.max(1, Math.round(Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) / WALK_M_PER_MIN));
}

/** "50 min", "1 hr", "1 hr 45 min". */
export function freeText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}

/**
 * Meetings ({ date, start, end }) in time order, with a gap row between two on the same day when there is free time:
 * [{ stop: m } | { gap: { date, from, to, minutes, walk, fromPlace, toPlace } }]. placeOf(m) is the meeting's place or null (online).
 */
export function dayPlan(meetings, placeOf) {
  const sorted = [...(meetings || [])].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const out = [];
  sorted.forEach((m, i) => {
    const prev = sorted[i - 1];
    const minutes = prev && prev.date === m.date && prev.end ? mins(m.start) - mins(prev.end) : 0;
    if (minutes > 0) {
      const [fromPlace, toPlace] = [placeOf(prev), placeOf(m)];
      out.push({ gap: { date: m.date, from: prev.end, to: m.start, minutes, walk: walkMinutes(fromPlace, toPlace), fromPlace, toPlace } });
    }
    out.push({ stop: m });
  });
  return out;
}

/**
 * Up to three ideas for a gap, one of each kind (an event, a study spot, food), each { ...candidate, walk }.
 * An idea fits when, after walking there from the last class and on to the next, it leaves 15 minutes there;
 * an event also has to be on that day and on while you can be there. Events that match your interests come first,
 * then the shortest detour. candidates: [{ kind, name, place, date?, start?, end?, forYou? }].
 */
export function fillGap(gap, candidates) {
  const from = gap.fromPlace || gap.toPlace;
  const to = gap.toPlace || gap.fromPlace;
  if (!from || !to) return [];
  const direct = walkMinutes(from, to);
  const fits = (candidates || []).flatMap((c) => {
    const there = walkMinutes(from, c.place);
    const back = walkMinutes(c.place, to);
    if (there == null || back == null) return [];
    let open = mins(gap.from) + there;
    let close = mins(gap.to) - back;
    if (c.kind === "event") {
      if (c.date !== gap.date) return [];
      open = Math.max(open, mins(c.start));
      close = Math.min(close, mins(c.end || c.start) || close);
    }
    return close - open >= MIN_STAY ? [{ ...c, walk: there, detour: there + back - direct }] : [];
  });
  fits.sort((a, b) => !!b.forYou - !!a.forYou || a.detour - b.detour);
  return KIND_ORDER.map((k) => fits.find((c) => c.kind === k)).filter(Boolean).map(({ detour, ...c }) => c);
}
