import { Link } from "react-router-dom";
import { imageUrl } from "../api";
import { eventStatus, formatShort, isLive, isOnNow, isPast } from "../utils";
import Icon from "./Icon";

export default function EventRow({ event, children }) {
  const date = new Date(event.eventDate);
  const live = isLive(event);
  const started = !live && isOnNow(event);
  const past = isPast(event.eventDate) && !live;
  const left = Math.max(event.capacity - event.registeredCount, 0);
  const percent = Math.min(100, Math.round((event.registeredCount / event.capacity) * 100));
  const status = eventStatus(event);
  const link = `/events/${event.id}`;

  return (
    <article className={`event-row${past || event.cancelled ? " past" : ""}${event.imageId ? " with-image" : ""}${live ? " is-live" : ""}`}>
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
          {event.featured && !past && !live && <span className="badge badge-featured"><Icon name="star" size={13} /> Featured</span>}
          {status && <span className={`badge badge-${status.tone}`}>{status.label}</span>}
          {event.postponedFrom && !event.cancelled && !past && !live && (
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
            {event.cancelled ? "Cancelled" : live ? "Happening now" : started ? "Started" : past ? "Finished" : left === 0 ? (event.ticketed ? "Sold out" : "Full") : `${left} of ${event.capacity} ${event.ticketed ? "places" : "seats"} left`}
          </small>
          {!past && !live && event.registrationOpen && (
            <small className="seats-deadline">
              {event.ticketed ? "Ticket sales close" : "Registration closes"} {formatShort(event.registrationDeadline)}
            </small>
          )}
        </div>
        {children && <div className="event-actions">{children}</div>}
      </div>
    </article>
  );
}
