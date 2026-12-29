import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { formatShort, isLive, isPast, lkr, fromPrice, timeUntil } from "../utils";
import { useNow } from "../useNow";
import Avatar from "../components/Avatar";
import AlbumCard from "../components/AlbumCard";
import Icon from "../components/Icon";
import Notice from "../components/Notice";
import Reveal from "../components/Reveal";

// How many events the "Coming up" list shows, and how many clubs the grid shows.
const LIST_SIZE = 6;
const CLUBS_SHOWN = 8;

// An event is a last chance when sign-up closes within this long, or few places are left.
const CLOSING_SOON_MS = 3 * 24 * 60 * 60 * 1000;
const placesLeft = (event) => Math.max(event.capacity - event.registeredCount, 0);
const fewLeft = (event) => placesLeft(event) <= Math.max(5, Math.ceil(event.capacity * 0.2));

/** Open events that close soon or are nearly full, most urgent first. */
function lastChances(events, now, skipIds) {
  return events
    .filter((e) => e.registrationOpen && !e.cancelled && !skipIds.has(e.id) && placesLeft(e) > 0)
    .map((e) => ({ event: e, closesIn: new Date(e.registrationDeadline).getTime() - now }))
    .filter(({ event, closesIn }) => closesIn > 0 && (closesIn <= CLOSING_SOON_MS || fewLeft(event)))
    .sort((a, b) => a.closesIn - b.closesIn)
    .slice(0, 4);
}

function LastChanceCard({ event, closesIn, now }) {
  const left = placesLeft(event);
  const unit = event.ticketed ? (left === 1 ? "place" : "places") : left === 1 ? "seat" : "seats";
  const taken = Math.min(100, Math.round((event.registeredCount / event.capacity) * 100));
  const closing = closesIn <= CLOSING_SOON_MS;
  const hot = fewLeft(event);
  return (
    <Link to={`/events/${event.id}`} className={`lc-card${closesIn <= 86400000 ? " urgent" : ""}`}>
      <span className="lc-media">
        {event.imageId ? <img src={imageUrl(event.imageId)} alt="" loading="lazy" /> : <span className="ecard-fallback" />}
        <span className={`lc-flag${hot ? " hot" : ""}`}>
          <Icon name={hot ? "users" : "clock"} size={13} />
          {hot ? `Only ${left} ${unit} left` : `Closes ${timeUntil(event.registrationDeadline, now)}`}
        </span>
      </span>
      <span className="lc-body">
        <span className="lc-club">{event.clubName}</span>
        <span className="lc-title">{event.title}</span>
        <span className="lc-meta">
          <Icon name="calendar" size={13} /> {formatShort(event.eventDate)}
        </span>
        <span className="lc-meter" aria-hidden="true">
          <span style={{ width: `${taken}%` }} />
        </span>
        <span className="lc-facts">
          <span>
            <strong>{left}</strong> of {event.capacity} {event.ticketed ? "places" : "seats"} left
          </span>
          {closing && hot && <span className="lc-closes">Closes {timeUntil(event.registrationDeadline, now)}</span>}
        </span>
        <span className="lc-cta">
          {event.ticketed ? `Get tickets · from ${lkr(fromPrice(event))}` : "Register now"} <Icon name="arrow" size={15} />
        </span>
      </span>
    </Link>
  );
}

/** Events you can still get into, but not for long. */
function LastChance({ items, now }) {
  return (
    <section className="home-section section-white" aria-labelledby="last-chance">
      <div className="home-inner">
        <div className="home-head">
          <div>
            <span className="home-kicker">
              <span className="lc-pulse" aria-hidden="true" /> Last chance
            </span>
            <h2 id="last-chance">Closing soon, filling fast</h2>
          </div>
          <Link to="/events" className="pill-link">
            All events <Icon name="arrow" size={16} />
          </Link>
        </div>
        <div className="lc-grid">
          {items.map(({ event, closesIn }) => (
            <LastChanceCard key={event.id} event={event} closesIn={closesIn} now={now} />
          ))}
        </div>
      </div>
    </section>
  );
}

/** The small labels on an event row: what kind of event it is, at a glance. */
function eventTags(event, live) {
  const tags = [];
  if (live) tags.push(["live", "Happening now"]);
  if (event.featured) tags.push(["sand", "Featured"]);
  tags.push(event.ticketed ? ["sand", `From ${lkr(fromPrice(event))}`] : ["plain", "Free"]);
  return tags;
}

/** One event in the "Coming up" list: picture on the left, the facts on the right. */
function EventRow({ event, live }) {
  const left = placesLeft(event);
  const status = event.cancelled
    ? "Cancelled"
    : event.registrationOpen
      ? `${left} ${event.ticketed ? (left === 1 ? "place" : "places") : left === 1 ? "seat" : "seats"} left`
      : event.full
        ? "Full"
        : "Registration closed";
  return (
    <Link to={`/events/${event.id}`} className="erow">
      <span className="erow-media">
        {event.imageId ? <img src={imageUrl(event.imageId)} alt="" loading="lazy" /> : <span className="ecard-fallback" />}
      </span>
      <span className="erow-body">
        <span className="erow-tags">
          {eventTags(event, live).map(([kind, label]) => (
            <span key={label} className={`etag etag-${kind}`}>
              {label}
            </span>
          ))}
        </span>
        <span className="erow-title">{event.title}</span>
        <span className="erow-meta">
          <span>
            <Icon name="calendar" size={15} /> {formatShort(event.eventDate)}
          </span>
          <span>
            <Icon name="pin" size={15} /> {event.venue}
          </span>
        </span>
        <span className="erow-foot">
          <span className="erow-club">{event.clubName}</span>
          <span className="erow-status">{status}</span>
        </span>
      </span>
      <span className="erow-go" aria-hidden="true">
        <Icon name="arrow" size={18} />
      </span>
    </Link>
  );
}

export default function Home() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    Promise.all([
      api.get("/events"),
      api.get("/clubs"),
      api.get("/albums?limit=3").catch(() => []),
      user && user.role !== "SUPER_ADMIN" ? api.get("/me/events").catch(() => []) : Promise.resolve([]),
    ])
      .then(([events, clubs, albums, mine]) => {
        const upcoming = events
          .filter((e) => !isPast(e.eventDate) && !e.cancelled)
          .sort((a, b) => new Date(a.eventDate) - new Date(b.eventDate));
        const members = clubs.reduce((sum, c) => sum + c.memberCount, 0);
        // The busiest clubs first.
        const popular = [...clubs].sort((a, b) => b.memberCount - a.memberCount);
        setData({ events, upcoming, clubs: popular, members, albums, myIds: new Set(mine.map((e) => e.id)) });
      })
      .catch((e) => setError(e.message));
  }, [user]);

  const now = useNow();
  const live = (data?.events ?? []).filter((e) => isLive(e, now));
  const liveIds = new Set(live.map((e) => e.id));
  // Events that are on now lead the list, then the next ones by date.
  const later = (data?.upcoming ?? []).filter((e) => new Date(e.eventDate).getTime() > now);
  const list = [...live, ...later].slice(0, LIST_SIZE);
  // Events you're already in don't need a nudge.
  const chances = lastChances(later, now, data?.myIds ?? new Set());
  const firstName = user?.name.split(/\s+/)[0];

  const search = (e) => {
    e.preventDefault();
    const words = query.trim();
    navigate(words ? `/events?q=${encodeURIComponent(words)}` : "/events");
  };

  return (
    <>
      <section className="sun-hero">
        <img className="sun-photo" src="/images/hero-sunset.webp" alt="" fetchPriority="high" />
        <div className="sun-inner">
          <span className="sun-pill">
            {live.length
              ? `${live.length} ${live.length === 1 ? "event" : "events"} happening right now`
              : later.length
                ? `${later.length} ${later.length === 1 ? "event" : "events"} coming up`
                : "Campus events & student clubs"}
          </span>
          <h1>{firstName ? `${firstName}, here's what's on campus.` : "Everything happening on campus."}</h1>
          <p className="sun-lead">Talks, workshops, hackathons and meetups from every student club, in one place.</p>
          <Link to="/events" className="btn btn-accent btn-large">
            Browse events <Icon name="arrow" size={18} />
          </Link>
          <form className="sun-search" role="search" onSubmit={search}>
            <Icon name="search" size={18} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search events by title or venue"
              aria-label="Search events"
            />
            <button type="submit" className="btn btn-primary btn-small">
              Search
            </button>
          </form>
        </div>
      </section>

      <Notice>{error}</Notice>

      {chances.length > 0 && <LastChance items={chances} now={now} />}

      <section className="home-section section-cream" aria-labelledby="coming-up">
        <div className="home-inner">
          <Reveal className="home-head">
            <div>
              <span className="home-kicker">Coming up</span>
              <h2 id="coming-up">What's on next</h2>
            </div>
            {list.length > 0 && (
              <Link to="/events" className="pill-link">
                See all events <Icon name="arrow" size={16} />
              </Link>
            )}
          </Reveal>
          {data === null && !error && (
            <div className="erow-list" aria-label="Loading events">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton-card short" />
              ))}
            </div>
          )}
          {data && list.length === 0 && (
            <p className="empty">Nothing coming up yet. Check back soon, or join a club to hear first.</p>
          )}
          <div className="erow-list">
            {list.map((event, i) => (
              <Reveal key={event.id} delay={(i % 3) * 70}>
                <EventRow event={event} live={liveIds.has(event.id)} />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {data?.albums.length > 0 && (
        <section className="home-section section-white" aria-labelledby="albums">
          <div className="home-inner">
            <Reveal className="home-head">
              <div>
                <span className="home-kicker">Photo albums &amp; media</span>
                <h2 id="albums">Fresh from the clubs</h2>
              </div>
            </Reveal>
            <div className="ecard-grid">
              {data.albums.map((album, i) => (
                <Reveal key={album.id} delay={i * 70}>
                  <AlbumCard album={album} showClub />
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {data?.clubs.length > 0 && (
        <section className={`home-section ${data.albums.length > 0 ? "section-cream" : "section-white"}`} aria-labelledby="clubs">
          <div className="home-inner">
            <Reveal className="home-head">
              <div>
                <span className="home-kicker">
                  {data.clubs.length} {data.clubs.length === 1 ? "club" : "clubs"} · {data.members}{" "}
                  {data.members === 1 ? "member" : "members"}
                </span>
                <h2 id="clubs">Clubs to join</h2>
              </div>
              <Link to="/clubs" className="pill-link">
                All clubs <Icon name="arrow" size={16} />
              </Link>
            </Reveal>
            <ul className="club-circles">
              {data.clubs.slice(0, CLUBS_SHOWN).map((club, i) => (
                <Reveal as="li" key={club.id} delay={(i % 4) * 60}>
                  <Link to={`/clubs/${club.id}`} className="club-circle">
                    <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar club-circle-logo" />
                    <strong>{club.name}</strong>
                    <small>
                      {club.kind === "photos" ? "Photo & media · " : ""}
                      {club.memberCount} {club.memberCount === 1 ? "member" : "members"}
                    </small>
                  </Link>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>
      )}

      {!user && (
        <section className="home-cta">
          <div className="home-inner">
            <h2>Ready to make the most of campus?</h2>
            <p>It's free, and takes a minute.</p>
            <div className="home-cta-actions">
              <Link to="/register" className="btn btn-primary btn-large">
                Sign up free <Icon name="arrow" size={18} />
              </Link>
              <Link to="/login" className="btn btn-outline btn-large">
                Log in
              </Link>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
