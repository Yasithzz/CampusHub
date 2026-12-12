import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { isPast } from "../utils";
import EventRow from "../components/EventRow";
import ClubCard from "../components/ClubCard";
import Notice from "../components/Notice";

const steps = [
  { title: "Create a free account", text: "Sign up with your name and email. It takes less than a minute." },
  { title: "Find what interests you", text: "Search events by title or venue, or browse everything a club runs." },
  { title: "Save your seat", text: "Register in one click and keep track of all your events in My space." },
];

export default function Home() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.get("/events"), api.get("/clubs")])
      .then(([events, clubs]) => {
        const upcoming = events.filter((e) => !isPast(e.eventDate));
        const seats = upcoming.reduce((sum, e) => sum + Math.max(e.capacity - e.registeredCount, 0), 0);
        const topClubs = [...clubs].sort((a, b) => b.memberCount - a.memberCount).slice(0, 3);
        setData({ upcoming, clubs, topClubs, seats });
      })
      .catch((e) => setError(e.message));
  }, []);

  const hasContent = data && (data.upcoming.length > 0 || data.clubs.length > 0);

  return (
    <>
      <section className="hero">
        <p className="eyebrow">Campus events &amp; student clubs</p>
        <h1>Everything happening on campus, in one place</h1>
        <p className="lead">
          Discover events run by student clubs, save your seat in seconds, and keep track of
          everything you've signed up for.
        </p>
        <div className="hero-actions">
          <Link to="/events" className="btn btn-light btn-large">
            Browse events
          </Link>
          {user ? (
            <Link to="/me" className="btn btn-outline-light btn-large">
              Go to My space
            </Link>
          ) : (
            <Link to="/register" className="btn btn-outline-light btn-large">
              Create a free account
            </Link>
          )}
        </div>
        {hasContent && (
          <dl className="hero-stats">
            <div>
              <dt>Upcoming events</dt>
              <dd>{data.upcoming.length}</dd>
            </div>
            <div>
              <dt>Student clubs</dt>
              <dd>{data.clubs.length}</dd>
            </div>
            <div>
              <dt>Seats available</dt>
              <dd>{data.seats}</dd>
            </div>
          </dl>
        )}
      </section>

      {!user && (
        <section className="section" aria-labelledby="how-it-works">
          <h2 id="how-it-works" className="section-title">
            How it works
          </h2>
          <ol className="steps">
            {steps.map((step, i) => (
              <li key={step.title} className="step">
                <span className="step-num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="section" aria-labelledby="coming-up">
        <div className="section-head">
          <h2 id="coming-up" className="section-title">
            Coming up
          </h2>
          {data?.upcoming.length > 0 && (
            <Link to="/events" className="section-link">
              See all events →
            </Link>
          )}
        </div>
        <Notice>{error}</Notice>
        {data === null && !error && <p className="empty">Loading events…</p>}
        {data?.upcoming.length === 0 && (
          <p className="empty">No upcoming events yet. Check back soon, or join a club.</p>
        )}
        <div className="agenda">
          {data?.upcoming.slice(0, 4).map((event) => (
            <EventRow key={event.id} event={event} />
          ))}
        </div>
      </section>

      {data?.topClubs.length > 0 && (
        <section className="section" aria-labelledby="clubs-preview">
          <div className="section-head">
            <h2 id="clubs-preview" className="section-title">
              Popular clubs
            </h2>
            <Link to="/clubs" className="section-link">
              See all clubs →
            </Link>
          </div>
          <div className="club-list">
            {data.topClubs.map((club) => (
              <ClubCard key={club.id} club={club}>
                <Link to={`/events?club=${club.id}`} className="btn btn-ghost btn-small">
                  See events
                </Link>
              </ClubCard>
            ))}
          </div>
        </section>
      )}

      {!user && (
        <section className="cta-band">
          <div>
            <h2>Ready to join in?</h2>
            <p>Create your free account to register for events and join clubs.</p>
          </div>
          <div className="cta-actions">
            <Link to="/register" className="btn btn-primary btn-large">
              Sign up free
            </Link>
            <Link to="/login" className="btn btn-ghost btn-large">
              Log in
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
