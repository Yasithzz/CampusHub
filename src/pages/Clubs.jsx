import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import ClubCard from "../components/ClubCard";
import JoinButton from "../components/JoinButton";
import Notice from "../components/Notice";

const loadClubs = () => api.get("/clubs");

export default function Clubs() {
  const { user } = useAuth();
  const { data: clubs, error: loadError, reload } = useLoad(loadClubs);
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;

  return (
    <>
      <header className="page-head page-head-row">
        <div>
          <h1>Clubs</h1>
          <p className="lead">
            Find your people. Ask to join a club, and once one of its admins approves you, you will hear about every
            event it runs.
          </p>
        </div>
        <Link to="/clubs/rankings" className="btn btn-ghost">
          🏆 Club rankings
        </Link>
      </header>
      <Notice>{error}</Notice>
      {clubs === null && !error && <p className="empty">Loading clubs…</p>}
      {clubs?.length === 0 && <p className="empty">No clubs have been created yet.</p>}

      <div className="club-list">
        {clubs?.map((club) => (
          <ClubCard key={club.id} club={club}>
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
        ))}
      </div>
    </>
  );
}
