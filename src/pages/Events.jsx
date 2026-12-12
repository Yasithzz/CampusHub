import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { isPast } from "../utils";
import EventRow from "../components/EventRow";
import Notice from "../components/Notice";

export default function Events() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const clubId = params.get("club") || "";

  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [showPast, setShowPast] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const loader = useCallback(async () => {
    const qs = new URLSearchParams();
    if (clubId) qs.set("clubId", clubId);
    if (search) qs.set("q", search);
    const [events, clubs, mine] = await Promise.all([
      api.get(`/events?${qs.toString()}`),
      api.get("/clubs"),
      user ? api.get("/me/events") : Promise.resolve([]),
    ]);
    return { events, clubs, myIds: new Set(mine.map((e) => e.id)) };
  }, [clubId, search, user]);

  const { data, error: loadError, reload } = useLoad(loader);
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

  const visible = (events || []).filter((e) => showPast || !isPast(e.eventDate));

  return (
    <>
      <header className="page-head">
        <h1>Events</h1>
        <p className="lead">Talks, workshops and get-togethers run by student clubs.</p>
      </header>

      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(input.trim());
        }}
      >
        <label className="field grow">
          <span>Search</span>
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Title or venue"
          />
        </label>
        <label className="field">
          <span>Club</span>
          <select
            value={clubId}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              if (e.target.value) next.set("club", e.target.value);
              else next.delete("club");
              setParams(next);
            }}
          >
            <option value="">All clubs</option>
            {clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary">
          Search
        </button>
      </form>

      <div className="list-bar">
        <label className="check">
          <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />
          Show past events
        </label>
        {events && visible.length > 0 && (
          <p className="result-count" role="status">
            {visible.length} {visible.length === 1 ? "event" : "events"}
          </p>
        )}
      </div>

      <Notice>{error}</Notice>
      <Notice type="success">{notice}</Notice>

      {events === null && !error && <p className="empty">Loading events…</p>}
      {events && visible.length === 0 && (
        <p className="empty">
          {search || clubId
            ? "No events match. Try a different search or club."
            : "No upcoming events yet. Check back soon."}
        </p>
      )}

      <div className="agenda">
        {visible.map((event) => {
          const registered = myIds.has(event.id);
          const past = isPast(event.eventDate);
          const full = event.registeredCount >= event.capacity;
          return (
            <EventRow key={event.id} event={event}>
              {!user && (
                <Link to="/login" state={{ from: "/events" }} className="btn btn-ghost btn-small">
                  Log in to register
                </Link>
              )}
              {user && registered && (
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() =>
                    act(() => api.del(`/events/${event.id}/register`), "Registration cancelled.")
                  }
                >
                  Cancel registration
                </button>
              )}
              {user && !registered && !past && (
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  disabled={full}
                  onClick={() =>
                    act(() => api.post(`/events/${event.id}/register`), "You're registered.")
                  }
                >
                  {full ? "Full" : "Register"}
                </button>
              )}
            </EventRow>
          );
        })}
      </div>
    </>
  );
}
