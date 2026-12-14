import { Link } from "react-router-dom";
import { imageUrl } from "../api";
import { formatShort, isPast } from "../utils";

export default function EventRow({ event, children }) {
  const date = new Date(event.eventDate);
  const past = isPast(event.eventDate);
  const left = Math.max(event.capacity - event.registeredCount, 0);
  const percent = Math.min(100, Math.round((event.registeredCount / event.capacity) * 100));
  const status = event.cancelled
    ? { label: "Cancelled", tone: "cancelled" }
    : past
      ? { label: "Finished", tone: "muted" }
      : left === 0
        ? { label: "Full", tone: "full" }
        : !event.registrationOpen
          ? { label: "Registration closed", tone: "closed" }
          : percent >= 85
            ? { label: "Few seats left", tone: "hot" }
            : null;
  const link = `/events/${event.id}`;

  return (
    <article className={`event-row${past || event.cancelled ? " past" : ""}${event.imageId ? " with-image" : ""}`}>
      <Link to={link} className={event.imageId ? "event-media has-image" : "event-media"} tabIndex={-1} aria-hidden="true">
        {event.imageId && <img src={imageUrl(event.imageId)} alt="" loading="lazy" />}
        <span className="date-block">
          <span className="date-day">{date.getDate()}</span>
          <span className="date-month">{date.toLocaleString([], { month: "short" })}</span>
          <span className="date-weekday">{date.toLocaleDateString([], { weekday: "short" })}</span>
        </span>
      </Link>

      <div className="event-main">
        <div className="event-title">
          <h3>
            <Link to={link}>{event.title}</Link>
          </h3>
          {event.featured && !past && <span className="badge badge-featured">★ Featured</span>}
          {status && <span className={`badge badge-${status.tone}`}>{status.label}</span>}
          {event.postponedFrom && !event.cancelled && !past && (
            <span className="badge badge-postponed" title={`First planned for ${formatShort(event.postponedFrom)}`}>
              Postponed
            </span>
          )}
        </div>
        <p className="event-meta">
          <span>{event.clubName}</span>
          <span>{date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
          <span>{event.venue}</span>
        </p>
        {event.description && <p className="event-desc">{event.description}</p>}
      </div>

      <div className="event-side">
        <div className="seats">
          <div className="seats-bar" aria-hidden="true">
            <span className={percent >= 85 ? "hot" : ""} style={{ width: `${percent}%` }} />
          </div>
          <small>
            {event.cancelled ? "Cancelled" : past ? "Finished" : left === 0 ? "Full" : `${left} of ${event.capacity} seats left`}
          </small>
          {!past && event.registrationOpen && (
            <small className="seats-deadline">Registration closes {formatShort(event.registrationDeadline)}</small>
          )}
        </div>
        {children && <div className="event-actions">{children}</div>}
      </div>
    </article>
  );
}
