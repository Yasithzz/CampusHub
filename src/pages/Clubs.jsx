import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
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
      <h1>Clubs</h1>
      <Notice>{error}</Notice>
      {clubs === null && !error && <p className="empty">Loading clubs…</p>}
      {clubs?.length === 0 && <p className="empty">No clubs have been created yet.</p>}

      <div className="club-list">
        {clubs?.map((club) => (
          <article className="club" key={club.id}>
            <div>
              <h3>{club.name}</h3>
              <p className="club-desc">{club.description}</p>
              <p className="muted">
                Run by {club.adminName}. {club.memberCount}{" "}
                {club.memberCount === 1 ? "member" : "members"}.
              </p>
            </div>
            <div className="club-actions">
              <Link to={`/events?club=${club.id}`} className="btn btn-ghost btn-small">
                See events
              </Link>
              {user ? (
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
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
