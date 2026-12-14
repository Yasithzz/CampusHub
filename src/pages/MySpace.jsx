import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { useNow } from "../useNow";
import { endOf, formatDate, formatTime, greeting, isLive, isPast, roleLabel, startedAgo, timeRange, timeUntil } from "../utils";
import Avatar from "../components/Avatar";
import EventRow from "../components/EventRow";
import Icon from "../components/Icon";
import Notice from "../components/Notice";
import Reveal from "../components/Reveal";

export default function MySpace() {
  const { user } = useAuth();
  const now = useNow();
  const loader = useCallback(async () => {
    const [events, clubs, allClubs, scanning] = await Promise.all([
      api.get("/me/events"),
      api.get("/me/clubs"),
      api.get("/clubs"),
      api.get("/tickets/scanning").catch(() => []),
    ]);
    return { events, clubs, waiting: allClubs.filter((c) => c.requested), scanning };
  }, []);
  const { data, error: loadError, reload } = useLoad(loader);
  const [actionError, setActionError] = useState("");
  const [tab, setTab] = useState("upcoming");
  const error = actionError || loadError;

  const events = data?.events ?? [];
  const started = (e) => new Date(e.eventDate).getTime() <= now;
  const liveNow = events.filter((e) => isLive(e, now));
  const upcoming = events.filter((e) => !started(e) && !e.cancelled);
  const past = events.filter((e) => (started(e) && !isLive(e, now)) || e.cancelled).reverse();
  const next = upcoming[0];
  const list = tab === "upcoming" ? upcoming : past;

  const cancel = async (event) => {
    if (!window.confirm(`Cancel your registration for "${event.title}"?`)) return;
    setActionError("");
    try {
      await api.del(`/events/${event.id}/register`);
      reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <>
      <section className="me-hero has-photo photo-me">
        <img className="bg-photo" src="/images/banner-me.webp" alt="" />
        <div className="aurora aurora-soft" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="me-hero-inner">
          <Avatar name={user.name} imageId={user.avatarId} className="user-avatar me-avatar" />
          <div className="me-hello">
            <p className="me-greet">{greeting()},</p>
            <h1>{user.name.split(/\s+/)[0]} 👋</h1>
            <p className="me-sub">
              {roleLabel(user.role)}
              {user.studentId && ` · ${user.studentId}`}
            </p>
          </div>
          <div className="me-hero-actions">
            <Link to="/events" className="btn btn-accent">
              Find events <Icon name="arrow" size={16} />
            </Link>
            <Link to="/tickets" className="btn btn-glass">
              <Icon name="ticket" size={16} /> My tickets
            </Link>
            <Link to="/settings" className="btn btn-glass">
              Settings
            </Link>
          </div>
        </div>
      </section>

      <Notice>{error}</Notice>

      {data && (
        <dl className="stat-tiles">
          {[
            ["ticket", "Coming up", upcoming.length],
            ["users", "Clubs joined", data.clubs.length],
            ["check", "Events attended", events.filter((e) => isPast(e.eventDate) && !e.cancelled && !isLive(e, now)).length],
            ["clock", "Join requests waiting", data.waiting.length],
          ].map(([icon, label, value], i) => (
            <Reveal key={label} delay={i * 60} className="stat-tile">
              <span className="stat-icon">
                <Icon name={icon} size={20} />
              </span>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </Reveal>
          ))}
        </dl>
      )}

      {data?.scanning.length > 0 && (
        <section className="scan-duty" aria-label="Ticket scanning">
          <Icon name="camera" size={22} />
          <div>
            <strong>You're helping at the door</strong>
            <ul>
              {data.scanning.map((e) => (
                <li key={e.id}>
                  {e.title} · {formatDate(e.eventDate)}{" "}
                  <Link to={`/scan/${e.id}`} className="btn btn-primary btn-small">
                    Scan tickets
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {liveNow.map((event) => (
        <section key={event.id} className="ticket ticket-live" aria-label="Happening now">
          <Link to={`/events/${event.id}`} className="ticket-media" tabIndex={-1} aria-hidden="true">
            {event.imageId ? <img src={imageUrl(event.imageId)} alt="" /> : <span className="hero-fallback" />}
          </Link>
          <div className="ticket-body">
            <span className="kicker kicker-live">
              <span className="live-dot" aria-hidden="true" /> Happening now · {startedAgo(event.eventDate, now)}
            </span>
            <h2>
              <Link to={`/events/${event.id}`}>{event.title}</Link>
            </h2>
            <p className="ticket-meta">
              <span>
                <Icon name="clock" size={16} /> Until {formatTime(endOf(event).toISOString())}
              </span>
              <span>
                <Icon name="pin" size={16} /> {event.venue}
              </span>
            </p>
            <p className="ticket-club">{event.clubName}</p>
          </div>
          <div className="ticket-stub" aria-hidden="true">
            <span>ON</span>
            <strong>NOW</strong>
            <span>{user.studentId || "STUDENT"}</span>
          </div>
        </section>
      ))}

      {next && (
        <Reveal as="section" className="ticket" aria-label="Your next event">
          <Link to={`/events/${next.id}`} className="ticket-media" tabIndex={-1} aria-hidden="true">
            {next.imageId ? <img src={imageUrl(next.imageId)} alt="" /> : <span className="hero-fallback" />}
          </Link>
          <div className="ticket-body">
            <span className="kicker">
              <Icon name="spark" size={14} /> Your next event · {timeUntil(next.eventDate, now)}
            </span>
            <h2>
              <Link to={`/events/${next.id}`}>{next.title}</Link>
            </h2>
            <p className="ticket-meta">
              <span>
                <Icon name="calendar" size={16} /> {formatDate(next.eventDate)}
              </span>
              <span>
                <Icon name="clock" size={16} /> {timeRange(next)}
              </span>
              <span>
                <Icon name="pin" size={16} /> {next.venue}
              </span>
            </p>
            <p className="ticket-club">{next.clubName}</p>
          </div>
          <div className="ticket-stub" aria-hidden="true">
            <span>ADMIT</span>
            <strong>1</strong>
            <span>{user.studentId || "STUDENT"}</span>
          </div>
        </Reveal>
      )}

      <div className="me-grid">
        <section aria-labelledby="my-events">
          <div className="section-head">
            <h2 id="my-events" className="display-title small">
              My events
            </h2>
            <div className="segmented" role="group" aria-label="Which of my events">
              <button type="button" aria-pressed={tab === "upcoming"} onClick={() => setTab("upcoming")}>
                Upcoming ({upcoming.length})
              </button>
              <button type="button" aria-pressed={tab === "past"} onClick={() => setTab("past")}>
                Past ({past.length})
              </button>
            </div>
          </div>
          {data === null && !error && <div className="skeleton-card short" />}
          {data && list.length === 0 && (
            <div className="empty empty-big">
              <Icon name="ticket" size={32} />
              <p>{tab === "upcoming" ? "You haven't registered for anything coming up." : "No past events yet."}</p>
              {tab === "upcoming" && (
                <Link to="/events" className="btn btn-primary btn-small">
                  Browse events
                </Link>
              )}
            </div>
          )}
          <div className="agenda">
            {list.map((event) => (
              <EventRow key={event.id} event={event}>
                {tab === "upcoming" &&
                  (event.ticketed ? (
                    <Link to="/tickets" className="btn btn-quiet btn-small">
                      Show ticket
                    </Link>
                  ) : (
                    <button type="button" className="btn btn-quiet btn-small" onClick={() => cancel(event)}>
                      Cancel registration
                    </button>
                  ))}
              </EventRow>
            ))}
          </div>
        </section>

        <aside aria-labelledby="my-clubs" className="me-side">
          <div className="section-head">
            <h2 id="my-clubs" className="display-title small">
              My clubs
            </h2>
            <Link to="/clubs" className="pill-link">
              Browse <Icon name="arrow" size={15} />
            </Link>
          </div>
          {data?.clubs.length === 0 && data.waiting.length === 0 && (
            <div className="empty">
              You haven't joined a club yet. <Link to="/clubs">Find one</Link>.
            </div>
          )}
          <ul className="club-mini-list">
            {data?.clubs.map((club) => (
              <li key={club.id}>
                <Link to={`/clubs/${club.id}`} className="club-mini">
                  <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar" />
                  <span>
                    <strong>{club.name}</strong>
                    <small>
                      {club.memberCount} {club.memberCount === 1 ? "member" : "members"}
                      {club.adminIds.includes(user.id) && " · you run it"}
                    </small>
                  </span>
                  <Icon name="arrow" size={16} />
                </Link>
              </li>
            ))}
            {data?.waiting.map((club) => (
              <li key={club.id}>
                <Link to={`/clubs/${club.id}`} className="club-mini waiting">
                  <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar" />
                  <span>
                    <strong>{club.name}</strong>
                    <small>⏳ Waiting for approval</small>
                  </span>
                  <Icon name="arrow" size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  );
}
