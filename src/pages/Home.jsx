import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { formatShort, isLive, isPast, lkr, fromPrice, timeUntil } from "../utils";
import { useNow } from "../useNow";
import Avatar from "../components/Avatar";
import ClubCard from "../components/ClubCard";
import EventCard from "../components/EventCard";
import AlbumCard from "../components/AlbumCard";
import Icon from "../components/Icon";
import Notice from "../components/Notice";
import Reveal from "../components/Reveal";

// The word in the headline changes every few seconds.
const WORDS = ["next event", "people", "club", "passion"];

// What the wall on the home page shows.
const WALL_FILTERS = [
  ["all", "Everything"],
  ["events", "Events"],
  ["albums", "Photo albums & media"],
];

/** Upcoming events and new albums taken turn about, so both show near the top. */
function mixWall(events, albums) {
  const items = [];
  for (let i = 0; i < Math.max(events.length, albums.length); i += 1) {
    if (events[i]) items.push({ kind: "event", item: events[i] });
    if (albums[i]) items.push({ kind: "album", item: albums[i] });
  }
  return items;
}

const FEATURES = [
  {
    icon: "calendar",
    title: "Every event, one feed",
    text: "Talks, workshops, hackathons and meetups from every club, searchable by title, venue or club.",
    big: true,
  },
  { icon: "ticket", title: "Register in a tap", text: "Your name and student ID are filled in for you." },
  { icon: "users", title: "Join your clubs", text: "Ask to join, and hear first when your clubs post something new." },
  { icon: "bell", title: "Never miss out", text: "Reminders the day before, and alerts if plans change." },
  { icon: "trophy", title: "Clubs compete", text: "Monthly rankings reward the most active clubs.", link: "/clubs/rankings" },
];

function WordCycle() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % WORDS.length), 2600);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="word-cycle">
      <span key={WORDS[index]} className="word-cycle-word">
        {WORDS[index]}.
      </span>
      <span className="sr-only">{WORDS.join(", ")}</span>
    </span>
  );
}

/** Days, hours, minutes and seconds until a date, ticking every second. */
function useCountdown(iso) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(new Date(iso).getTime() - now, 0);
  return [
    ["days", Math.floor(left / 86400000)],
    ["hrs", Math.floor(left / 3600000) % 24],
    ["min", Math.floor(left / 60000) % 60],
    ["sec", Math.floor(left / 1000) % 60],
  ];
}

/** The soonest event, with a live countdown, where the hero used to show numbers. */
function NextUp({ event }) {
  const parts = useCountdown(event.eventDate);
  return (
    <Link to={`/events/${event.id}`} className="next-up">
      <span className="next-up-media">
        {event.imageId ? <img src={imageUrl(event.imageId)} alt="" /> : <span className="ecard-fallback" />}
      </span>
      <span className="next-up-text">
        <span className="next-up-label">Next up · {event.clubName}</span>
        <span className="next-up-title">{event.title}</span>
        <span className="next-up-meta">
          <Icon name="pin" size={13} /> {event.venue}
        </span>
      </span>
      <span className="countdown" aria-label={`Starts ${formatShort(event.eventDate)}`}>
        {parts.map(([unit, value]) => (
          <span key={unit} className="countdown-part" aria-hidden="true">
            <strong>{String(value).padStart(2, "0")}</strong>
            <small>{unit}</small>
          </span>
        ))}
      </span>
    </Link>
  );
}

/** A nudge to sign up for the first card's event, in words that fit how it is going. */
function nudgeFor(event) {
  const left = Math.max(event.capacity - event.registeredCount, 0);
  if (left === 0) return null;
  const almostGone = left <= Math.max(5, Math.ceil(event.capacity * 0.2));
  if (event.ticketed) {
    return almostGone
      ? { icon: "ticket", text: `Only ${left} ${left === 1 ? "place" : "places"} left`, cta: "Get yours" }
      : { icon: "ticket", text: `Tickets from ${lkr(fromPrice(event))}`, cta: "Get yours" };
  }
  if (almostGone) return { icon: "spark", text: `Only ${left} ${left === 1 ? "seat" : "seats"} left`, cta: "Grab one" };
  if (event.registeredCount >= 3) return { icon: "users", text: `${event.registeredCount} students going`, cta: "Join them" };
  return { icon: "spark", text: "Free entry", cta: "Save your seat" };
}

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

/** First thing under the hero: events you can still get into, but not for long. */
function LastChance({ items, now }) {
  return (
    <section className="last-chance" aria-labelledby="last-chance">
      <div className="lc-inner">
        <div className="lc-head">
          <div>
            <span className="lc-kicker">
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

/** Up to three real upcoming events, drawn as floating cards next to the headline. */
function HeroCards({ events, liveIds = new Set() }) {
  if (events.length === 0) {
    return (
      <div className="hero-visual hero-visual-empty" aria-hidden="true">
        {["Workshops", "Hackathons", "Meetups"].map((label, i) => (
          <span key={label} className={`float-chip float-${i + 1}`}>
            <Icon name={["spark", "calendar", "users"][i]} size={16} /> {label}
          </span>
        ))}
        <span className="hero-orb" />
      </div>
    );
  }
  return (
    <div className={`hero-visual cards-${events.length}`}>
      {events.map((event, i) => (
        <Link
          key={event.id}
          to={`/events/${event.id}`}
          className={`float-card float-${i + 1}${liveIds.has(event.id) ? " float-live" : ""}`}
        >
          <span className="float-card-media">
            {event.imageId ? <img src={imageUrl(event.imageId)} alt="" /> : <span className="ecard-fallback" />}
            {liveIds.has(event.id) && (
              <span className="tag tag-live float-live-tag">
                <span className="live-dot" aria-hidden="true" /> Live now
              </span>
            )}
          </span>
          <span className="float-card-body">
            <span className="float-card-club">{event.clubName}</span>
            <span className="float-card-title">{event.title}</span>
            <span className="float-card-meta">
              {liveIds.has(event.id) ? (
                <>
                  <Icon name="pin" size={14} /> Happening now · {event.venue}
                </>
              ) : (
                <>
                  <Icon name="calendar" size={14} /> {formatShort(event.eventDate)}
                </>
              )}
            </span>
          </span>
        </Link>
      ))}
      {(() => {
        const lead = events.find((e) => !liveIds.has(e.id) && e.registrationOpen && !e.cancelled);
        const nudge = lead && nudgeFor(lead);
        return nudge ? (
          <Link to={`/events/${lead.id}`} className="float-chip float-badge float-nudge" aria-label={`${nudge.text}: ${nudge.cta} for ${lead.title}`}>
            <Icon name={nudge.icon} size={15} />
            <span>{nudge.text}</span>
            <span className="nudge-cta">
              {nudge.cta} <Icon name="arrow" size={14} />
            </span>
          </Link>
        ) : null;
      })()}
    </div>
  );
}

// With this many clubs or more the strip scrolls; fewer sit still in one row.
const SCROLL_FROM = 6;

function ClubItem({ club, hidden = false }) {
  return (
    <li>
      <Link to={`/clubs/${club.id}`} className="strip-club" tabIndex={hidden ? -1 : undefined}>
        <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar strip-logo" />
        <span className="strip-text">
          <strong>{club.name}</strong>
          <small>
            {club.kind === "photos" ? "Photo & media · " : ""}
            {club.memberCount} {club.memberCount === 1 ? "member" : "members"}
          </small>
        </span>
      </Link>
    </li>
  );
}

/** The clubs on CampusHub under the hero: a quiet row of logos, scrolling only when there are many. */
function ClubStrip({ clubs, members }) {
  const scrolls = clubs.length >= SCROLL_FROM;
  return (
    <section className="club-strip" aria-label="Clubs on CampusHub">
      <div className="club-strip-inner">
        <div className="strip-head">
          <span className="strip-label">Student clubs</span>
          <strong>
            {clubs.length} {clubs.length === 1 ? "club" : "clubs"} · {members} {members === 1 ? "member" : "members"}
          </strong>
          <Link to="/clubs" className="strip-all">
            Browse all <Icon name="arrow" size={14} />
          </Link>
        </div>
        <div className={scrolls ? "strip-rail scrolls" : "strip-rail"}>
          <div className="strip-track">
            {(scrolls ? [0, 1] : [0]).map((copy) => (
              <ul key={copy} className="strip-list" aria-hidden={copy === 1 || undefined}>
                {clubs.map((club) => (
                  <ClubItem key={club.id} club={club} hidden={copy === 1} />
                ))}
              </ul>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      api.get("/events"),
      api.get("/clubs"),
      api.get("/events?featured=1"),
      api.get("/clubs/rankings?period=month").catch(() => null),
      api.get("/albums?limit=6").catch(() => []),
      user && user.role !== "SUPER_ADMIN" ? api.get("/me/events").catch(() => []) : Promise.resolve([]),
    ])
      .then(([events, clubs, spotlight, rankings, albums, mine]) => {
        const upcoming = events
          .filter((e) => !isPast(e.eventDate) && !e.cancelled)
          .sort((a, b) => new Date(a.eventDate) - new Date(b.eventDate));
        const members = clubs.reduce((sum, c) => sum + c.memberCount, 0);
        const byId = new Map(clubs.map((c) => [c.id, c]));
        const topClubs = (rankings?.list ?? [])
          .slice(0, 3)
          .filter((r) => byId.has(r.club.id))
          .map((r) => ({ ...byId.get(r.club.id), rank: r.rank, points: r.points }));
        setData({ events, upcoming, clubs, topClubs, members, spotlight, albums, myIds: new Set(mine.map((e) => e.id)) });
      })
      .catch((e) => setError(e.message));
  }, [user]);

  const now = useNow();
  const live = (data?.events ?? []).filter((e) => isLive(e, now));
  // Leave out events that have just started from "what's next".
  const upcoming = (data?.upcoming ?? []).filter((e) => new Date(e.eventDate).getTime() > now);
  // Events you're already in don't need a nudge.
  const chances = lastChances(upcoming, now, data?.myIds ?? new Set());
  const firstName = user?.name.split(/\s+/)[0];
  const [wallFilter, setWallFilter] = useState("all");
  const albums = data?.albums ?? [];
  const wall =
    wallFilter === "events"
      ? upcoming.slice(0, 9).map((item) => ({ kind: "event", item }))
      : wallFilter === "albums"
        ? albums.map((item) => ({ kind: "album", item }))
        : mixWall(upcoming.slice(0, 6), albums).slice(0, 9);

  return (
    <>
      <section className="home-hero has-photo">
        <img className="bg-photo" src="/images/hero-campus.webp" alt="" fetchPriority="high" />
        <div className="home-hero-inner">
          <div className="hero-copy">
            <span className="live-pill">
              <span className="live-dot" aria-hidden="true" />
              {live.length
                ? `${live.length} ${live.length === 1 ? "event" : "events"} happening right now`
                : upcoming.length
                ? `${upcoming.length} ${upcoming.length === 1 ? "event" : "events"} coming up on campus`
                : "Campus events & student clubs"}
            </span>
            <h1>
              {firstName ? `${firstName}, find your` : "Find your"} <WordCycle />
            </h1>
            <p className="hero-lead">
              CampusHub brings every club and every event on campus into one place. Discover what's on, save your seat
              in seconds, and never miss a thing.
            </p>
            <div className="hero-actions">
              <Link to="/events" className="btn btn-accent btn-large">
                Explore events <Icon name="arrow" size={18} />
              </Link>
              {user ? (
                <Link to="/me" className="btn btn-glass btn-large">
                  Go to My space
                </Link>
              ) : (
                <Link to="/register" className="btn btn-glass btn-large">
                  Create a free account
                </Link>
              )}
            </div>
            {upcoming.length > 0 && <NextUp event={upcoming[0]} />}
          </div>
          <HeroCards
            events={[...live, ...(data?.spotlight.length ? data.spotlight : upcoming).filter((e) => !isLive(e, now))].slice(0, 3)}
            liveIds={new Set(live.map((e) => e.id))}
          />
        </div>
      </section>

      {chances.length > 0 && <LastChance items={chances} now={now} />}

      {data?.clubs.length > 0 && <ClubStrip clubs={data.clubs} members={data.members} />}

      <Notice>{error}</Notice>

      {data?.spotlight.length > 0 && (
        <section className="band band-photo has-photo" aria-labelledby="spotlight">
          <img className="bg-photo" src="/images/nature-falls.webp" alt="" loading="lazy" />
          <div className="band-inner">
            <Reveal className="section-head">
            <div>
              <span className="kicker">
                <Icon name="spark" size={14} /> Spotlight
              </span>
              <h2 id="spotlight" className="display-title">
                Don't miss these
              </h2>
            </div>
            <span className="section-note">The events clubs are most excited about</span>
          </Reveal>
          <div className="spot-rail">
            {data.spotlight.map((event, i) => (
              <Reveal key={event.id} delay={i * 80} className="spot-slide">
                <Link to={`/events/${event.id}`} className="spot-big">
                  {event.imageId ? <img src={imageUrl(event.imageId)} alt="" loading="lazy" /> : <span className="hero-fallback" />}
                  <span className="spot-shade" />
                  <span className="spot-text">
                    <span className="spot-club">{event.clubName}</span>
                    <span className="spot-title">{event.title}</span>
                    <span className="spot-meta">
                      <Icon name="calendar" size={15} /> {formatShort(event.eventDate)} · {event.venue}
                    </span>
                    <span className="spot-cta">
                      {event.registrationOpen
                        ? `${Math.max(event.capacity - event.registeredCount, 0)} seats left`
                        : event.full
                          ? "Full"
                          : "Registration closed"}
                      <Icon name="arrow" size={16} />
                    </span>
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
          </div>
        </section>
      )}

      <section className="band band-photo has-photo band-tall" aria-labelledby="coming-up">
        <img className="bg-photo" src="/images/nature-sunrise.webp" alt="" loading="lazy" />
        <div className="band-inner">
        <Reveal className="section-head">
          <div>
            <span className="kicker">
              <Icon name="spark" size={14} /> The campus wall
            </span>
            <h2 id="coming-up" className="display-title">
              What's happening
            </h2>
          </div>
          {upcoming.length > 0 && wallFilter !== "albums" && (
            <Link to="/events" className="pill-link">
              See all events <Icon name="arrow" size={16} />
            </Link>
          )}
        </Reveal>
        {data && albums.length > 0 && (
          <div className="segmented wall-filter" role="group" aria-label="What to show on the wall">
            {WALL_FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={wallFilter === key} onClick={() => setWallFilter(key)}>
                {label}
              </button>
            ))}
          </div>
        )}
        {data === null && !error && (
          <div className="ecard-grid" aria-label="Loading events">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-card" />
            ))}
          </div>
        )}
        {data && wall.length === 0 && (
          <p className="empty">
            {wallFilter === "albums"
              ? "No photo albums yet."
              : "Nothing coming up yet. Check back soon, or join a club to hear first."}
          </p>
        )}
        <div className="ecard-grid wall-grid">
          {wall.map(({ kind, item }, i) => (
            <Reveal key={`${kind}-${item.id}`} delay={(i % 3) * 90}>
              {kind === "event" ? <EventCard event={item} /> : <AlbumCard album={item} showClub />}
            </Reveal>
          ))}
        </div>
        </div>
      </section>

      {!user && (
        <section className="band band-dark band-photo has-photo" aria-labelledby="why">
          <img className="bg-photo" src="/images/nature-river.webp" alt="" loading="lazy" />
          <div className="band-inner">
          <Reveal className="section-head">
            <div>
              <span className="kicker">
                <Icon name="spark" size={14} /> Why CampusHub
              </span>
              <h2 id="why" className="display-title">
                Campus life, made simple
              </h2>
            </div>
            <span className="section-note">From finding an event to joining a club, all in one place.</span>
          </Reveal>
          <div className="bento">
            {FEATURES.map((f, i) => {
              const body = (
                <>
                  <span className="bento-icon">
                    <Icon name={f.icon} size={22} />
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                  {f.big && (
                    <span className="bento-art" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  )}
                </>
              );
              return (
                <Reveal key={f.title} delay={i * 70} className={f.big ? "bento-tile bento-big" : "bento-tile"}>
                  {f.link ? (
                    <Link to={f.link} className="bento-link">
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                </Reveal>
              );
            })}
          </div>
          </div>
        </section>
      )}

      {data?.topClubs.length > 0 && (
        <section className="band band-photo has-photo" aria-labelledby="clubs-preview">
          <img className="bg-photo" src="/images/nature-sunset.webp" alt="" loading="lazy" />
          <div className="band-inner">
          <Reveal className="section-head">
            <div>
              <span className="kicker">
                <Icon name="trophy" size={14} /> Leaderboard
              </span>
              <h2 id="clubs-preview" className="display-title">
                Top clubs this month
              </h2>
            </div>
            <Link to="/clubs/rankings" className="pill-link">
              See the rankings <Icon name="arrow" size={16} />
            </Link>
          </Reveal>
          <div className="club-list">
            {data.topClubs.map((club, i) => (
              <Reveal key={club.id} delay={i * 90}>
                <ClubCard club={club}>
                  <span className="rank-pill">
                    {["🥇", "🥈", "🥉"][club.rank - 1] ?? `#${club.rank}`} {club.points} pts
                  </span>
                  <Link to={`/clubs/${club.id}`} className="btn btn-ghost btn-small">
                    View club
                  </Link>
                </ClubCard>
              </Reveal>
            ))}
          </div>
          </div>
        </section>
      )}

      {!user && (
        <Reveal as="section" className="cta-glow has-photo">
          <img className="bg-photo" src="/images/banner-clubs.webp" alt="" loading="lazy" />
          <div className="cta-glow-inner">
            <h2>Ready to make the most of campus?</h2>
            <p>
              Join {data?.members ? `${data.members.toLocaleString()} students in ` : ""}
              {data?.clubs.length || "the"} {data?.clubs.length === 1 ? "club" : "clubs"} already on CampusHub. It's
              free and takes a minute.
            </p>
            <div className="hero-actions">
              <Link to="/register" className="btn btn-accent btn-large">
                Sign up free <Icon name="arrow" size={18} />
              </Link>
              <Link to="/login" className="btn btn-glass btn-large">
                Log in
              </Link>
            </div>
          </div>
        </Reveal>
      )}
    </>
  );
}
