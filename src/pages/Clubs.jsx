import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import ClubCard from "../components/ClubCard";
import Icon from "../components/Icon";
import JoinButton from "../components/JoinButton";
import Notice from "../components/Notice";
import Reveal from "../components/Reveal";

const loadClubs = () => api.get("/clubs");

export default function Clubs() {
  const { user } = useAuth();
  const { data: clubs, error: loadError, reload } = useLoad(loadClubs);
  const [actionError, setActionError] = useState("");
  const [query, setQuery] = useState("");
  const error = actionError || loadError;

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (clubs ?? []).filter((c) =>
    words.every((w) => [c.name, c.description].some((v) => v.toLowerCase().includes(w)))
  );
  const mine = (clubs ?? []).filter((c) => c.member).length;

  return (
    <>
      <header className="page-banner has-photo photo-low">
        <img className="bg-photo" src="/images/banner-clubs.webp" alt="" />
        <div className="aurora aurora-soft" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="page-banner-inner">
          <span className="kicker kicker-light">
            <Icon name="users" size={14} /> Clubs
          </span>
          <h1>Find your people</h1>
          <p className="lead">
            Ask to join a club. Once one of its admins approves you, you'll hear first about everything it runs.
          </p>
          <div className="banner-row">
            <label className="search-bar search-bar-solo">
              <Icon name="search" size={20} />
              <span className="sr-only">Search clubs</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search clubs by name or interest"
              />
            </label>
            <Link to="/clubs/rankings" className="btn btn-glass">
              <Icon name="trophy" size={18} /> Club rankings
            </Link>
          </div>
        </div>
      </header>

      <Notice>{error}</Notice>
      {clubs && (
        <p className="result-count" role="status">
          {shown.length} {shown.length === 1 ? "club" : "clubs"}
          {user && mine > 0 && ` · you're in ${mine}`}
        </p>
      )}
      {clubs === null && !error && (
        <div className="club-list" aria-label="Loading clubs">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-card" />
          ))}
        </div>
      )}
      {clubs?.length === 0 && <p className="empty">No clubs have been created yet.</p>}
      {clubs?.length > 0 && shown.length === 0 && <p className="empty">No clubs match “{query}”.</p>}

      <div className="club-list">
        {shown.map((club, i) => (
          <Reveal key={club.id} delay={(i % 3) * 80}>
            <ClubCard club={club}>
              <Link to={`/clubs/${club.id}`} className="btn btn-ghost btn-small">
                View club
              </Link>
              {user?.role === "SUPER_ADMIN" ? (
                <Link to={`/manage?club=${club.id}`} className="btn btn-primary btn-small">
                  Manage
                </Link>
              ) : user && club.adminIds.includes(user.id) ? (
                <Link to={`/manage?club=${club.id}`} className="btn btn-primary btn-small">
                  Manage club
                </Link>
              ) : user ? (
                <JoinButton club={club} onChanged={reload} onError={setActionError} small />
              ) : (
                <Link to="/login" state={{ from: "/clubs" }} className="btn btn-primary btn-small">
                  Log in to join
                </Link>
              )}
            </ClubCard>
          </Reveal>
        ))}
      </div>
    </>
  );
}
