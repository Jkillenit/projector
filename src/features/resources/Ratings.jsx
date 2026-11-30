import { useState } from "react";
import seed from "../../demo/demo-day.seed.json";
import { Button, TextLink } from "../../components/ui/index.jsx";
import { NOTE_MAX, cleanRating, ratingSummary, setRating } from "./ratings.js";

/** Stars and a note for one place or club (#217, mock). Your rating is saved on this computer only. */
export function Ratings({ itemId, name, profile, onProfile }) {
  const mine = profile.ratings?.[itemId] || null;
  const [editing, setEditing] = useState(false);
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState("");
  const { average, count } = ratingSummary(itemId, seed.ratings, mine);

  const open = () => {
    setStars(mine?.stars || 0);
    setNote(mine?.note || "");
    setEditing(true);
  };
  const save = async (rating) => {
    await onProfile({ ratings: setRating(profile.ratings, itemId, rating) });
    setEditing(false);
  };

  return (
    <div className="ratings">
      <span className="t-small">
        {count ? `${average} out of 5 from ${count} ${count === 1 ? "rating" : "ratings"} ` : "No ratings yet. "}
        <span className="t-faint">(demo ratings, made up)</span>
      </span>
      {editing ? (
        <div className="ratings-form">
          <span className="t-small" id={`rate-h-${itemId}`}>Your rating, 1 (not worth it) to 5 (go)</span>
          <div className="ui-chips" role="group" aria-labelledby={`rate-h-${itemId}`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className="ratings-star" aria-pressed={stars === n} aria-label={`${n} out of 5 for ${name}`} onClick={() => setStars(n)}>
                {n}
              </button>
            ))}
          </div>
          <label className="vh" htmlFor={`rate-note-${itemId}`}>A short note (optional)</label>
          <textarea id={`rate-note-${itemId}`} className="ui-input" rows={2} maxLength={NOTE_MAX} placeholder="Was it worth going? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <span className="t-small t-faint">{note.length}/{NOTE_MAX}. Rate the place, not a person. Saved on this computer only.</span>
          <div className="ui-chips">
            <Button size="sm" variant="primary" disabled={!cleanRating(stars, note)} onClick={() => save(cleanRating(stars, note))}>Save</Button>
            {mine ? <Button size="sm" variant="quiet" onClick={() => save(null)}>Remove my rating</Button> : null}
            <Button size="sm" variant="quiet" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      ) : mine ? (
        <span className="t-small">
          You gave it {mine.stars} out of 5. <TextLink onClick={open}>Edit</TextLink>
        </span>
      ) : (
        <TextLink onClick={open}>Rate it</TextLink>
      )}
    </div>
  );
}
