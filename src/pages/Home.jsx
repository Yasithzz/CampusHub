import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { isPast } from "../utils";
import EventRow from "../components/EventRow";
import Notice from "../components/Notice";

export default function Home() {
  const { user } = useAuth();
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get("/events")
      .then((list) => setEvents(list.filter((e) => !isPast(e.eventDate)).slice(0, 5)))
      .catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <section className="intro">
        <h1>What's on at campus</h1>
        <p>
          Find events run by student clubs, save a seat, and keep track of everything you've
          signed up for.
        </p>
        <div className="intro-actions">
          <Link to="/events" className="btn btn-primary">
            Browse all events
          </Link>
          {!user && (
            <Link to="/register" className="btn btn-ghost">
              Create an account
            </Link>
          )}
        </div>
      </section>

      <section aria-labelledby="coming-up">
        <h2 id="coming-up" className="section-title">
          Coming up
        </h2>
        <Notice>{error}</Notice>
        {events === null && !error && <p className="empty">Loading events…</p>}
        {events?.length === 0 && (
          <p className="empty">No upcoming events yet. Check back soon, or join a club.</p>
        )}
        <div className="agenda">
          {events?.map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </div>
        {events?.length > 0 && (
          <p className="more">
            <Link to="/events">See every event</Link>
          </p>
        )}
      </section>
    </>
  );
}
