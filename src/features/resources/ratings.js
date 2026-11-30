/**
 * Resource and club ratings (#217). A MOCK: seeded ratings are made-up demo data, and your own rating
 * is saved on this computer only (profile.ratings). Only places and clubs get ratings, never named people.
 */

export const NOTE_MAX = 200;

/** { average, count } for one place or club, counting the seeds plus your own rating if you made one. */
export function ratingSummary(itemId, seeds, mine) {
  const stars = seeds.filter((r) => r.itemId === itemId).map((r) => r.stars);
  if (mine?.stars) stars.push(mine.stars);
  if (!stars.length) return { average: null, count: 0 };
  const average = Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10;
  return { average, count: stars.length };
}

/** A clean rating to save, or null if it is not valid. Stars are whole numbers 1 to 5; the note is trimmed and cut to 200. */
export function cleanRating(stars, note) {
  const s = Number(stars);
  if (!Number.isInteger(s) || s < 1 || s > 5) return null;
  return { stars: s, note: String(note ?? "").trim().slice(0, NOTE_MAX) };
}

/** profile.ratings after saving (rating) or removing (null) one item's rating. */
export function setRating(ratings, itemId, rating) {
  const next = { ...(ratings || {}) };
  if (rating) next[itemId] = rating;
  else delete next[itemId];
  return next;
}
