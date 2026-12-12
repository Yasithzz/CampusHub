import { isPast } from "../utils";

export default function EventRow({ event, children }) {
  const date = new Date(event.eventDate);
  const past = isPast(event.eventDate);
  const left = Math.max(event.capacity - event.registeredCount, 0);
  const percent = Math.min(100, Math.round((event.registeredCount / event.capacity) * 100));
  const status = past
    ? { label: "Finished", tone: "muted" }
    : left === 0
      ? { label: "Full", tone: "full" }
      : percent >= 85
        ? { label: "Few seats left", tone: "hot" }
        : null;

  return (
    <article className={past ? "event-row past" : "event-row"}>
      <div className="date-block" aria-hidden="true">
        <span className="date-day">{date.getDate()}</span>
        <span className="date-month">{date.toLocaleString([], { month: "short" })}</span>
        <span className="date-weekday">{date.toLocaleDateString([], { weekday: "short" })}</span>
      </div>

      <div className="event-main">
        <div className="event-title">
          <h3>{event.title}</h3>
          {status && <span className={`badge badge-${status.tone}`}>{status.label}</span>}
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
            {past ? "Finished" : left === 0 ? "Full" : `${left} of ${event.capacity} seats left`}
          </small>
        </div>
        {children && <div className="event-actions">{children}</div>}
      </div>
    </article>
  );
}
