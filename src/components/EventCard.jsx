import { Link } from "react-router-dom";
import { imageUrl } from "../api";
import { eventStatus, fromPrice, isLive, isOnNow, isPast, lkr, timeRange } from "../utils";
import Icon from "./Icon";

/** An event as a card with its picture: used in grids on the home and events pages. */
export default function EventCard({ event, registered = false, children }) {
  const date = new Date(event.eventDate);
  const live = isLive(event);
  const started = !live && isOnNow(event);
  const past = isPast(event.eventDate) && !live;
  const left = Math.max(event.capacity - event.registeredCount, 0);
  const percent = Math.min(100, Math.round((event.registeredCount / event.capacity) * 100));
  const status = eventStatus(event);
  const link = `/events/${event.id}`;

  return (
    <article className={`ecard${past || event.cancelled ? " is-dim" : ""}${live ? " is-live" : ""}`}>
      <Link to={link} className="ecard-media" tabIndex={-1} aria-hidden="true">
        {event.imageId ? (
          <img src={imageUrl(event.imageId)} alt="" loading="lazy" />
        ) : (
          <span className="ecard-fallback">{event.title.slice(0, 1)}</span>
        )}
        <span className="ecard-date">
          <span className="ecard-day">{date.getDate()}</span>
          <span className="ecard-month">{date.toLocaleString([], { month: "short" })}</span>
        </span>
        <span className="ecard-tags">
          {event.featured && !past && !live && !event.cancelled && <span className="tag tag-featured"><Icon name="star" size={13} /> Featured</span>}
          {registered && (
            <span className="tag tag-going">
              <Icon name="check" size={13} /> Going
            </span>
          )}
          {status && (
            <span className={`tag tag-${status.tone}`}>
              {status.tone === "live" && <span className="live-dot" aria-hidden="true" />}
              {status.label}
            </span>
          )}
          {event.postponedFrom && !event.cancelled && !past && !live && <span className="tag tag-postponed">Postponed</span>}
          {event.ticketed && !past && !event.cancelled && (
            <span className="tag tag-price">
              <Icon name="ticket" size={13} /> {event.ticketTypes.length > 1 ? "From " : ""}
              {lkr(fromPrice(event))}
            </span>
          )}
        </span>
      </Link>
      <div className="ecard-body">
        <span className="ecard-club">{event.clubName}</span>
        <h3 className="ecard-title">
          <Link to={link}>{event.title}</Link>
        </h3>
        <p className="ecard-meta">
          <span>
            <Icon name="clock" size={15} />
            {date.toLocaleDateString([], { weekday: "short" })}, {timeRange(event)}
          </span>
          <span>
            <Icon name="pin" size={15} />
            {event.venue}
          </span>
        </p>
        <div className="ecard-foot">
          <div className="ecard-seats">
            <span className="meter" aria-hidden="true">
              <span className={percent >= 85 ? "hot" : ""} style={{ width: `${percent}%` }} />
            </span>
            <small>
              {event.cancelled
                ? "Cancelled"
                : live
                  ? `Happening now · ${event.registeredCount} going`
                  : started
                    ? "Started"
                    : past
                      ? "Finished"
                    : left === 0
                      ? event.ticketed ? "Sold out" : "Full"
                      : `${left} of ${event.capacity} ${event.ticketed ? "places" : "seats"} left`}
            </small>
          </div>
          {children && <div className="ecard-actions">{children}</div>}
        </div>
      </div>
    </article>
  );
}
