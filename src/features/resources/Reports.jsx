import { useState } from "react";
import reports from "../../demo/session_reports.json";
import { Button, Chip, TextLink } from "../../components/ui/index.jsx";
import { localDayKey } from "../../lib/dates.js";
import { REPORT_FIELDS, REPORT_NOTE_MAX, addReport, daysAgo, lastConfirmed, noShowCount } from "./resourceView.js";

/**
 * Did sessions here really happen? (#7, mock). Seeded reports are made-up demo data; your no-show reports are saved on
 * this computer only (profile.noShows). Shows on tutoring, and on any place that has session reports.
 */
export function SessionTrust({ r, profile, onProfile }) {
  const last = lastConfirmed(reports, r.id);
  const seeded = noShowCount(reports, r.id);
  if (r.category !== "tutoring" && !last && !seeded) return null;
  const today = localDayKey(new Date());
  const all = profile.noShows || [];
  const mine = all.filter((n) => n.resourceId === r.id);
  const total = seeded + mine.length;
  const todays = mine.find((n) => n.at === today);
  return (
    <div className="ratings">
      <span className="t-small">
        {last ? `Last confirmed session: ${daysAgo(last.scheduled_days_ago)}.` : "No confirmed sessions yet."}{" "}
        {total ? `${total} no-show${total === 1 ? "" : "s"} reported${mine.length ? `, ${mine.length} by you` : ""}. ` : ""}
        <span className="t-faint">(demo reports, made up)</span>
      </span>
      {todays ? (
        <span className="t-small t-muted" role="status">
          You reported a no-show today. Saved on this computer. <TextLink onClick={() => onProfile({ noShows: all.filter((n) => n !== todays) })}>Undo</TextLink>
        </span>
      ) : (
        <TextLink onClick={() => onProfile({ noShows: [...all, { resourceId: r.id, at: today }] })}>Report a no-show</TextLink>
      )}
    </div>
  );
}

/** "Report wrong info" (#12): what is wrong and an optional note, saved on this computer only (profile.resourceReports). */
export function ReportWrongInfo({ r, profile, onProfile }) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) return <span className="t-small t-muted" role="status">Thanks. Saved on this computer.</span>;
  if (!open) return <TextLink onClick={() => setOpen(true)}>Report wrong info</TextLink>;
  const save = async () => {
    await onProfile({ resourceReports: addReport(profile.resourceReports, { resourceId: r.id, field, note }, localDayKey(new Date())) });
    setSaved(true);
  };
  return (
    <div className="ratings-form">
      <span className="t-small" id={`wrong-h-${r.id}`}>What is wrong?</span>
      <div className="ui-chips" role="group" aria-labelledby={`wrong-h-${r.id}`}>
        {REPORT_FIELDS.map(([id, label]) => (
          <Chip key={id} filter pressed={field === id} onClick={() => setField(id)}>{label}</Chip>
        ))}
      </div>
      <label className="vh" htmlFor={`wrong-note-${r.id}`}>What should it say? (optional)</label>
      <textarea id={`wrong-note-${r.id}`} className="ui-input" rows={2} maxLength={REPORT_NOTE_MAX} placeholder="What should it say? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <span className="t-small t-faint">Saved on this computer only. Nothing is sent.</span>
      <div className="ui-chips">
        <Button size="sm" variant="primary" disabled={!field} onClick={save}>Save report</Button>
        <Button size="sm" variant="quiet" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
}
