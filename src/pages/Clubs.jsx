import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import ClubCard from "../components/ClubCard";
import Notice from "../components/Notice";

const loadClubs = () => api.get("/clubs");

export default function Clubs() {
  const { user } = useAuth();
  const { data: clubs, error: loadError, reload } = useLoad(loadClubs);
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;

  const toggle = async (club) => {
    setActionError("");
    try {
      if (club.member) await api.del(`/clubs/${club.id}/join`);
      else await api.post(`/clubs/${club.id}/join`);
      reload();
    } catch (e) {
      setActionError(e.message);
    }
  };

  return (
    <>
      <header className="page-head page-head-row">
        <div>
          <h1>Clubs</h1>
          <p className="lead">Find your people. Join a club to stay close to the events it runs.</p>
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
              <button
                type="button"
                className={club.member ? "btn btn-ghost btn-small" : "btn btn-primary btn-small"}
                onClick={() => toggle(club)}
              >
                {club.member ? "Leave club" : "Join club"}
              </button>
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
