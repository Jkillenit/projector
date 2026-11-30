import { TextLink } from "../../components/ui/index.jsx";
import { SOURCE_NAMES } from "./campusEvents.js";

/**
 * What an event is about (#218). Many feed events have little or no description, so then we say where it came from
 * and link out, instead of leaving the card blank. `withLink`: also show the link when there is a description.
 */
export function EventAbout({ e, withLink = false }) {
  const from = SOURCE_NAMES[e.source] || SOURCE_NAMES.demo;
  const link = e.url ? <TextLink href={e.url} external>See details</TextLink> : null;
  if (e.about) {
    return (
      <span className="event-about t-small">
        {e.about} {withLink && link ? <>{link}</> : null}
      </span>
    );
  }
  return (
    <span className="event-about t-small t-muted">
      No description yet. From {from}.{link ? <> {link}</> : null}
    </span>
  );
}
