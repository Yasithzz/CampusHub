import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { formatDate, formatTime, isLive, isPast, lkr, fromPrice, photoCount, timeUntil } from "../utils";
import { useNow } from "../useNow";
import Avatar from "../components/Avatar";
import { EmptyState, ErrorState } from "../components/EmptyState";
import Icon from "../components/Icon";
import Reveal from "../components/Reveal";
import SectionHeader from "../components/SectionHeader";
import Skeleton from "../components/Skeleton";
import "../styles/home.css";

// How many events sit beside the lead event, and how many clubs the grid shows.
const LIST_SIZE = 4;
const CLUBS_SHOWN = 6;

// An event is a last chance when sign-up closes within this long, or few places are left.
const CLOSING_SOON_MS = 3 * 24 * 60 * 60 * 1000;
const placesLeft = (event) => Math.max(event.capacity - event.registeredCount, 0);
const fewLeft = (event) => placesLeft(event) <= Math.max(5, Math.ceil(event.capacity * 0.2));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Open events that close soon or are nearly full, most urgent first. */
function lastChances(events, now, skipIds) {
  return events
    .filter((e) => e.registrationOpen && !e.cancelled && !skipIds.has(e.id) && placesLeft(e) > 0)
    .map((e) => ({ event: e, closesIn: new Date(e.registrationDeadline).getTime() - now }))
    .filter(({ event, closesIn }) => closesIn > 0 && (closesIn <= CLOSING_SOON_MS || fewLeft(event)))
    .sort((a, b) => a.closesIn - b.closesIn)
    .slice(0, 3);
}

/** "Free", or the cheapest ticket. */
const priceLabel = (event) => (event.ticketed ? `From ${lkr(fromPrice(event))}` : "Free entry");

/** The event photo, or a plain dusk block with the club's initial when there is none. */
function EventPhoto({ event, eager = false }) {
  return event.imageId ? (
    <img src={imageUrl(event.imageId)} alt="" loading={eager ? "eager" : "lazy"} />
  ) : (
    <span className="hm-photo-fallback" aria-hidden="true">
      {event.clubName?.[0] ?? "C"}
    </span>
  );
}

/** A calendar-style date: month over day. */
function DateBlock({ iso }) {
  const d = new Date(iso);
  return (
    <span className="hm-date" aria-hidden="true">
      <span>{d.toLocaleDateString([], { month: "short" })}</span>
      <strong>{d.getDate()}</strong>
    </span>
  );
}

/** The large event that opens "Coming up": the featured one if there is one, else the next one. */
function LeadEvent({ event, live }) {
  return (
    <Link to={`/events/${event.id}`} className="hm-lead lift">
      <span className="hm-lead-photo">
        <EventPhoto event={event} />
        <span className="hm-lead-tags">
          {live && <span className="chip-tag coral">Happening now</span>}
          {event.featured && !live && (
            <span className="chip-tag gold">
              <Icon name="star" size={13} /> Featured
            </span>
          )}
        </span>
      </span>
      <span className="hm-lead-body">
        <span className="hm-club">{event.clubName}</span>
        <span className="hm-lead-title">{event.title}</span>
        <span className="hm-meta">
          <span>
            <Icon name="calendar" size={16} /> {formatDate(event.eventDate)}, {formatTime(event.eventDate)}
          </span>
          <span>
            <Icon name="pin" size={16} /> {event.venue}
          </span>
        </span>
        <span className="hm-lead-foot">
          <span className="hm-price">{priceLabel(event)}</span>
          <span className="hm-go">
            See details <Icon name="arrow" size={16} className="icon icon-nudge" />
          </span>
        </span>
      </span>
    </Link>
  );
}

/** A compact line in the "Coming up" list: date, title, club and venue. */
function EventLine({ event, live }) {
  return (
    <Link to={`/events/${event.id}`} className="hm-line">
      <DateBlock iso={event.eventDate} />
      <span className="hm-line-body">
        <span className="hm-line-title">{event.title}</span>
        <span className="hm-line-meta">
          {live ? <span className="hm-live">Happening now</span> : formatTime(event.eventDate)} · {event.venue}
        </span>
        <span className="hm-line-club">
          {event.clubName} · {priceLabel(event)}
        </span>
      </span>
      <Icon name="chevron-right" size={18} className="icon hm-line-go" />
    </Link>
  );
}

/** A card in the dusk "Closing soon" band: how many places are left and when sign-up closes. */
function ChanceCard({ event, closesIn, now }) {
  const left = placesLeft(event);
  const taken = Math.min(100, Math.round((event.registeredCount / event.capacity) * 100));
  const hot = fewLeft(event);
  return (
    <Link to={`/events/${event.id}`} className="hm-chance lift">
      <span className="hm-chance-photo">
        <EventPhoto event={event} />
      </span>
      <span className="hm-chance-body">
        <span className="hm-chance-flag">
          <Icon name={hot ? "users" : "clock"} size={14} />
          {hot ? `Only ${plural(left, event.ticketed ? "place" : "seat")} left` : `Sign-up closes ${timeUntil(event.registrationDeadline, now)}`}
        </span>
        <span className="hm-chance-title">{event.title}</span>
        <span className="hm-chance-meta">
          {event.clubName} · {formatDate(event.eventDate)}
        </span>
        <span className="hm-meter" aria-hidden="true">
          <span style={{ width: `${taken}%` }} />
        </span>
        <span className="hm-chance-facts">
          {left} of {event.capacity} left
          {closesIn <= CLOSING_SOON_MS && hot && <> · closes {timeUntil(event.registrationDeadline, now)}</>}
        </span>
      </span>
    </Link>
  );
}

/** A club with its cover photo, logo, size and a line of its description. */
function ClubTile({ club }) {
  return (
    <Link to={`/clubs/${club.id}`} className="hm-club-card lift">
      <span className="hm-club-cover">
        {club.coverImageId ? (
          <img src={imageUrl(club.coverImageId)} alt="" loading="lazy" />
        ) : (
          <img src="/images/hero-sunset.webp" alt="" loading="lazy" />
        )}
      </span>
      <span className="hm-club-body">
        <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar hm-club-logo" />
        <span className="hm-club-name">{club.name}</span>
        {club.description && <span className="hm-club-desc">{club.description}</span>}
        <span className="hm-club-count">
          <Icon name="users" size={15} /> {plural(club.memberCount, "member")}
          {club.kind === "photos" && " · Photo & media"}
        </span>
      </span>
    </Link>
  );
}

/** One big album beside two smaller ones. */
function Albums({ albums }) {
  return (
    <div className={`hm-albums n-${albums.length}`}>
      {albums.map((album, i) => (
        <Reveal key={album.id} delay={i * 80} className="hm-album-cell">
          <Link to={`/albums/${album.id}`} className="hm-album">
            {album.coverImageId || album.previewImageIds?.[0] ? (
              <img src={imageUrl(album.coverImageId || album.previewImageIds[0])} alt="" loading="lazy" />
            ) : (
              <span className="hm-photo-fallback" aria-hidden="true" />
            )}
            <span className="hm-album-text">
              <span className="hm-album-club">{album.clubName}</span>
              <span className="hm-album-title">{album.title}</span>
              <span className="hm-album-count">
                <Icon name="images" size={14} /> {photoCount(album.photoCount)}
              </span>
            </span>
          </Link>
        </Reveal>
      ))}
    </div>
  );
}

const STEPS = [
  ["Make an account with your student ID", "Your ID number links your sign-ups and tickets to you. It takes about a minute."],
  ["Register for free events, or buy a ticket", "Free events need one tap. Paid ones are paid online through PayHere."],
  ["Show your QR code at the door", "Your pass lives under My tickets. Club volunteers scan it as you walk in."],
];

export default function Home() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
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
        setError("");
        setData({ events, upcoming, clubs: popular, members, albums, myIds: new Set(mine.map((e) => e.id)) });
      })
      .catch((e) => setError(e.message));
  }, [user, attempt]);

  const now = useNow();
  const live = (data?.events ?? []).filter((e) => isLive(e, now));
  const liveIds = new Set(live.map((e) => e.id));
  // Events that are on now lead, then the next ones by date.
  const later = (data?.upcoming ?? []).filter((e) => new Date(e.eventDate).getTime() > now);
  const ahead = [...live, ...later];
  // The lead event is the first featured one, or simply the next one.
  const lead = ahead.find((e) => e.featured) ?? ahead[0];
  const rest = ahead.filter((e) => e !== lead).slice(0, LIST_SIZE);
  const next = ahead[0];
  // Events you're already in don't need a nudge.
  const chances = lastChances(later, now, data?.myIds ?? new Set());
  const firstName = user?.name.split(/\s+/)[0];

  const search = (e) => {
    e.preventDefault();
    const words = query.trim();
    navigate(words ? `/events?q=${encodeURIComponent(words)}` : "/events");
  };

  const retry = () => {
    setError("");
    setAttempt((n) => n + 1);
  };

  return (
    <div className="hm">
      <section className="hm-hero">
        <img className="hm-hero-photo" src="/images/hero-sunset.webp" alt="" fetchPriority="high" />
        <div className="container hm-hero-grid">
          <div className="hm-hero-text">
            <p className="eyebrow">
              {live.length
                ? `${plural(live.length, "event")} happening right now`
                : data
                  ? `${plural(later.length, "event")} coming up · ${plural(data.clubs.length, "club")}`
                  : "Campus events & student clubs"}
            </p>
            <h1>{firstName ? `${firstName}, here's what's on after class.` : "Talks, gigs and workshops, after class."}</h1>
            <p className="hm-lead-text">
              Every student club posts its events here. Register for free ones in a tap, buy tickets for the rest, and
              walk in with a QR pass.
            </p>
            <div className="hm-hero-actions">
              <Link to="/events" className="btn btn-accent btn-large">
                Browse events <Icon name="arrow" size={18} className="icon icon-nudge" />
              </Link>
              <Link to="/clubs" className="btn btn-light btn-large">
                See the clubs
              </Link>
            </div>
            <form className="hm-search" role="search" onSubmit={search}>
              <Icon name="search" size={18} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search events or venues"
                aria-label="Search events"
              />
              <button type="submit" className="btn btn-primary btn-small">
                Search
              </button>
            </form>
          </div>

          {next && (
            <Link to={`/events/${next.id}`} className="hm-next">
              <span className="hm-next-label">{liveIds.has(next.id) ? "On right now" : "Next up"}</span>
              <span className="hm-next-row">
                <DateBlock iso={next.eventDate} />
                <span>
                  <span className="hm-next-title">{next.title}</span>
                  <span className="hm-next-meta">
                    {formatTime(next.eventDate)} · {next.venue}
                  </span>
                </span>
              </span>
            </Link>
          )}
        </div>
      </section>

      {error && (
        <div className="container hm-block">
          <ErrorState onRetry={retry}>
            We couldn't reach CampusHub just now ({error}). Check your connection, then try again.
          </ErrorState>
        </div>
      )}

      <section className="hm-section" aria-labelledby="coming-up">
        <div className="container">
          <Reveal>
            <SectionHeader
              id="coming-up"
              eyebrow="Coming up"
              title="What's on next"
              text={data ? `${plural(later.length, "event")} on the calendar from ${plural(data.clubs.length, "club")}.` : null}
              action={
                ahead.length > 0 && (
                  <Link to="/events" className="text-link">
                    All events <Icon name="arrow" size={16} />
                  </Link>
                )
              }
            />
          </Reveal>

          {data === null && !error && (
            <div className="hm-upcoming" aria-label="Loading events">
              <Skeleton height={420} />
              <div className="hm-lines">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={84} />
                ))}
              </div>
            </div>
          )}

          {data && ahead.length === 0 && (
            <EmptyState
              icon="calendar"
              title="No events on the calendar yet"
              action={
                <Link to="/clubs" className="btn btn-ghost btn-small">
                  Find a club to follow
                </Link>
              }
            >
              Clubs post their talks, workshops and meetups here. Join one and you'll get a notification when it adds
              something.
            </EmptyState>
          )}

          {lead && (
            <div className={`hm-upcoming${rest.length ? "" : " solo"}`}>
              <Reveal>
                <LeadEvent event={lead} live={liveIds.has(lead.id)} />
              </Reveal>
              {rest.length > 0 && (
                <Reveal delay={120} className="hm-lines">
                  {rest.map((event) => (
                    <EventLine key={event.id} event={event} live={liveIds.has(event.id)} />
                  ))}
                </Reveal>
              )}
            </div>
          )}
        </div>
      </section>

      {chances.length > 0 && (
        <section className="hm-section hm-dusk on-dark" aria-labelledby="closing-soon">
          <div className="container hm-split">
            <Reveal className="hm-split-head">
              <SectionHeader
                id="closing-soon"
                eyebrow="Last chance"
                title="Closing soon, filling fast"
                text="Sign-up for these ends in the next three days, or there are only a few places left."
                action={
                  <Link to="/events" className="text-link">
                    See every event <Icon name="arrow" size={16} />
                  </Link>
                }
              />
            </Reveal>
            <div className="hm-chances">
              {chances.map(({ event, closesIn }, i) => (
                <Reveal key={event.id} delay={i * 80}>
                  <ChanceCard event={event} closesIn={closesIn} now={now} />
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {data?.clubs.length > 0 && (
        <section className="hm-section hm-white" aria-labelledby="clubs">
          <div className="container">
            <Reveal>
              <SectionHeader
                id="clubs"
                eyebrow={`${plural(data.clubs.length, "club")} · ${plural(data.members, "member")}`}
                title="Clubs to join"
                text="Join a club to hear about its events first. Some clubs approve new members before they join."
                action={
                  <Link to="/clubs" className="text-link">
                    All clubs <Icon name="arrow" size={16} />
                  </Link>
                }
              />
            </Reveal>
            <div className="hm-clubs">
              {data.clubs.slice(0, CLUBS_SHOWN).map((club, i) => (
                <Reveal key={club.id} delay={(i % 3) * 80}>
                  <ClubTile club={club} />
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {data?.albums.length > 0 && (
        <section className="hm-section" aria-labelledby="albums">
          <div className="container">
            <Reveal>
              <SectionHeader
                id="albums"
                eyebrow="Photos from events"
                title="Fresh from the clubs"
                text="Albums that clubs uploaded after their latest events."
              />
            </Reveal>
            <Albums albums={data.albums} />
          </div>
        </section>
      )}

      {!user && (
        <section className="hm-section hm-white" aria-labelledby="how-it-works">
          <div className="container hm-how">
            <Reveal className="hm-how-photo">
              <img src="/images/hero-campus.webp" alt="Students walking across campus in the evening" loading="lazy" />
            </Reveal>
            <Reveal delay={120} className="hm-how-text">
              <SectionHeader id="how-it-works" eyebrow="New here?" title="From sign-up to the door in three steps" />
              <ol className="hm-steps">
                {STEPS.map(([title, text], i) => (
                  <li key={title}>
                    <span className="hm-step-n">{i + 1}</span>
                    <span>
                      <strong>{title}</strong>
                      <span>{text}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <div className="hm-hero-actions">
                <Link to="/register" className="btn btn-primary btn-large">
                  Create your account <Icon name="arrow" size={18} className="icon icon-nudge" />
                </Link>
                <Link to="/login" className="btn btn-ghost btn-large">
                  I already have one
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      )}
    </div>
  );
}
