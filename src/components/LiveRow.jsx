import { Link } from "react-router-dom";
import { imageUrl } from "../api";
import { endOf, formatTime } from "../utils";
import Icon from "./Icon";

/** An event that is on right now, as one wide row with how far through it is (`now` from useNow). */
export default function LiveRow({ event, now, registered = false, children }) {
  const start = new Date(event.eventDate).getTime();
  const end = endOf(event).getTime();
  const done = Math.min(100, Math.max(0, Math.round(((now - start) / (end - start)) * 100)));
  const minutesLeft = Math.max(Math.round((end - now) / 60000), 0);
  const left = minutesLeft >= 60 ? `${Math.floor(minutesLeft / 60)} h ${minutesLeft % 60} min left` : `${minutesLeft} min left`;
  const link = `/events/${event.id}`;

  return (
    <article className="live-row">
      <Link to={link} className="live-row-media" tabIndex={-1} aria-hidden="true">
        {event.imageId ? <img src={imageUrl(event.imageId)} alt="" loading="lazy" /> : <span className="ecard-fallback" />}
        <span className="tag tag-live">
          <span className="live-dot" aria-hidden="true" /> Live
        </span>
      </Link>
      <div className="live-row-main">
        <span className="ecard-club">{event.clubName}</span>
        <h3 className="live-row-title">
          <Link to={link}>{event.title}</Link>
        </h3>
        <p className="live-row-meta">
          <span>
            <Icon name="pin" size={15} /> {event.venue}
          </span>
          <span>
            <Icon name="clock" size={15} /> {formatTime(event.eventDate)} – {formatTime(new Date(end).toISOString())}
          </span>
          {registered && (
            <span className="live-row-going">
              <Icon name="check" size={14} /> You're going
            </span>
          )}
        </p>
        <div className="live-row-progress">
          <span className="live-row-bar" aria-hidden="true">
            <span style={{ width: `${done}%` }} />
          </span>
          <small>{left}</small>
        </div>
      </div>
      {children && <div className="live-row-actions">{children}</div>}
    </article>
  );
}
