import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { useNow } from "../useNow";
import { isLive, isPast } from "../utils";
import Avatar from "../components/Avatar";
import EventCard from "../components/EventCard";
import LiveRow from "../components/LiveRow";
import Icon from "../components/Icon";
import Notice from "../components/Notice";
import Reveal from "../components/Reveal";

const monthKey = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth()).padStart(2, "0")}`;
};
const monthLabel = (iso) => new Date(iso).toLocaleDateString([], { month: "long", year: "numeric" });

export default function Events() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const clubId = params.get("club") || "";
  const when = params.get("when") === "past" ? "past" : "upcoming";
  const mineOnly = params.get("mine") === "1";
  const search = params.get("q") || "";
  const [input, setInput] = useState(search);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const loader = useCallback(async () => {
    const qs = new URLSearchParams();
    if (clubId) qs.set("clubId", clubId);
    if (search) qs.set("q", search);
    const [events, clubs, mine] = await Promise.all([
      api.get(`/events?${qs.toString()}`),
      api.get("/clubs"),
      user && user.role !== "SUPER_ADMIN" ? api.get("/me/events") : Promise.resolve([]),
    ]);
    return { events, clubs, myIds: new Set(mine.map((e) => e.id)) };
  }, [clubId, search, user]);

  const { data, error: loadError, reload } = useLoad(loader);
  const now = useNow();
  const events = data?.events ?? null;
  const clubs = data?.clubs ?? [];
  const myIds = data?.myIds ?? new Set();
  const error = actionError || loadError;

  const act = async (action, successMessage) => {
    setNotice("");
    setActionError("");
    try {
      await action();
      setNotice(successMessage);
      reload();
    } catch (e) {
      setActionError(e.message);
    }
  };

  const mine = (events || []).filter((e) => !mineOnly || myIds.has(e.id));
  // On right now (started, not yet ended): shown on their own above what is coming up.
  const live = when === "upcoming" ? mine.filter((e) => isLive(e, now)) : [];
  const visible = mine.filter((e) =>
    when === "past" ? isPast(e.eventDate) && !isLive(e, now) : !isPast(e.eventDate)
  );
  if (when === "past") visible.reverse();

  // Group by month, in the order the events come.
  const groups = [];
  for (const event of visible) {
    const key = monthKey(event.eventDate);
    if (groups.at(-1)?.key !== key) groups.push({ key, label: monthLabel(event.eventDate), events: [] });
    groups.at(-1).events.push(event);
  }
  const canSeeMine = user && user.role !== "SUPER_ADMIN";

  const renderCard = (event, i) => {
    const registered = myIds.has(event.id);
    const past = isPast(event.eventDate);
    const canRegister = user && canSeeMine && !registered && !past && event.registrationOpen;
    return (
      <Reveal key={event.id} delay={(i % 3) * 70}>
        <EventCard event={event} registered={registered}>
          {canRegister ? (
            <Link to={`/events/${event.id}`} className="btn btn-primary btn-small">
              Register
            </Link>
          ) : (
            <Link to={`/events/${event.id}`} className="btn btn-ghost btn-small">
              Details
            </Link>
          )}
          {registered && !past && !event.cancelled && (
            <button
              type="button"
              className="btn btn-quiet btn-small"
              onClick={() =>
                window.confirm(`Cancel your registration for "${event.title}"?`) &&
                act(() => api.del(`/events/${event.id}/register`), "Registration cancelled.")
              }
            >
              Cancel
            </button>
          )}
        </EventCard>
      </Reveal>
    );
  };

  return (
    <>
      <header className="page-banner has-photo">
        <img className="bg-photo" src="/images/banner-events.webp" alt="" />
        <div className="aurora aurora-soft" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="page-banner-inner">
          <span className="kicker kicker-light">
            <Icon name="calendar" size={14} /> Workshops &amp; Events
          </span>
          <h1>What's happening on campus</h1>
          <p className="lead">Talks, workshops, hackathons and get-togethers run by student clubs.</p>
          <form
            className="search-bar"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              setParam("q", input.trim());
            }}
          >
            <Icon name="search" size={20} />
            <label className="sr-only" htmlFor="event-search">
              Search events
            </label>
            <input
              id="event-search"
              type="search"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (!e.target.value) setParam("q", "");
              }}
              placeholder="Search by title or venue"
            />
            <button type="submit" className="btn btn-primary">
              Search
            </button>
          </form>
        </div>
      </header>

      <div className="filter-bar">
        <div className="segmented" role="group" aria-label="Which events">
          <button type="button" aria-pressed={when === "upcoming"} onClick={() => setParam("when", "")}>
            Upcoming
          </button>
          <button type="button" aria-pressed={when === "past"} onClick={() => setParam("when", "past")}>
            Past
          </button>
        </div>
        {canSeeMine && (
          <button
            type="button"
            className={mineOnly ? "chip active" : "chip"}
            aria-pressed={mineOnly}
            onClick={() => setParam("mine", mineOnly ? "" : "1")}
          >
            <Icon name="ticket" size={15} /> My events
          </button>
        )}
        <div className="club-chip-row" role="group" aria-label="Filter by club">
          <button
            type="button"
            className={clubId ? "chip" : "chip active"}
            aria-pressed={!clubId}
            onClick={() => setParam("club", "")}
          >
            All clubs
          </button>
          {clubs.map((c) => (
            <button
              key={c.id}
              type="button"
              className={clubId === c.id ? "chip active" : "chip"}
              aria-pressed={clubId === c.id}
              onClick={() => setParam("club", clubId === c.id ? "" : c.id)}
            >
              <Avatar name={c.name} imageId={c.logoImageId} className="chip-logo" />
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <Notice>{error}</Notice>
      <Notice type="success">{notice}</Notice>

      {events && (
        <p className="result-count" role="status">
          {visible.length} {visible.length === 1 ? "event" : "events"}
          {search && ` for “${search}”`}
        </p>
      )}

      {events === null && !error && (
        <div className="ecard-grid" aria-label="Loading events">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton-card" />
          ))}
        </div>
      )}
      {events && visible.length === 0 && live.length === 0 && (
        <div className="empty empty-big">
          <Icon name="calendar" size={34} />
          <p>
            {search || clubId || mineOnly
              ? "No events match. Try another search or club."
              : when === "past"
                ? "No past events yet."
                : "No upcoming events yet. Check back soon."}
          </p>
          {(search || clubId || mineOnly) && (
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => {
                setInput("");
                setParams(when === "past" ? { when: "past" } : {}, { replace: true });
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {live.length > 0 && (
        <section className="live-group" aria-labelledby="live-now">
          <h2 id="live-now" className="live-title">
            <span className="live-dot" aria-hidden="true" /> Happening now
            <small>{live.length === 1 ? "1 event on right now" : `${live.length} events on right now`}</small>
          </h2>
          <div className="live-list">
            {live.map((event) => (
              <LiveRow key={event.id} event={event} now={now} registered={myIds.has(event.id)}>
                <Link to={`/events/${event.id}`} className="btn btn-live btn-small">
                  See event <Icon name="arrow" size={15} />
                </Link>
              </LiveRow>
            ))}
          </div>
        </section>
      )}

      {groups.map((group) => (
        <section key={group.key} className="month-group" aria-label={group.label}>
          <h2 className="month-title">{group.label}</h2>
          <div className="ecard-grid">
            {group.events.map(renderCard)}
          </div>
        </section>
      ))}
    </>
  );
}
