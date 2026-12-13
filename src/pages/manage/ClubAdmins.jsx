import { useCallback, useState } from "react";
import { api } from "../../api";
import { useAuth } from "../../auth-context";
import { useLoad } from "../../useLoad";
import { initials, roleLabel } from "../../utils";
import Notice from "../../components/Notice";

const loadUsers = () => api.get("/admin/users");

/** Super admins choose who runs the club; the club's own admins see who they share it with. */
export default function ClubAdmins({ club, onChanged, notify }) {
  const { user } = useAuth();
  const isSuper = user.role === "SUPER_ADMIN";
  const noUsers = useCallback(async () => null, []);
  const { data: users } = useLoad(isSuper ? loadUsers : noUsers);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const change = async (action, message) => {
    setBusy(true);
    setError("");
    try {
      await action();
      notify(message);
      onChanged();
      setQuery("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches =
    words.length === 0
      ? []
      : (users ?? [])
          .filter((u) => u.role !== "SUPER_ADMIN" && !club.adminIds.includes(u.id))
          .filter((u) => words.every((w) => [u.name, u.email, u.studentId].some((v) => v.toLowerCase().includes(w))))
          .slice(0, 6);

  return (
    <section className="panel">
      <h2 className="panel-title">Club admins</h2>
      <p className="muted">
        {isSuper
          ? "Club admins run this club: its events, details and gallery. A club can have more than one admin."
          : "These people run this club with you. Only a super admin can add or remove club admins."}
      </p>

      {club.admins.length === 0 ? (
        <p className="empty">No admins yet. {isSuper && "Search for a student below to make them this club's admin."}</p>
      ) : (
        <ul className="people">
          {club.admins.map((a) => (
            <li key={a.id}>
              <span className="user-avatar" aria-hidden="true">
                {initials(a.name)}
              </span>
              <span className="people-name">
                {a.name}
                {a.id === user.id && <span className="badge badge-muted">You</span>}
              </span>
              {isSuper && (
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  disabled={busy}
                  onClick={() =>
                    window.confirm(`Remove ${a.name} as an admin of ${club.name}?`) &&
                    change(() => api.del(`/clubs/${club.id}/admins/${a.id}`), `${a.name} is no longer an admin of ${club.name}.`)
                  }
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {isSuper && (
        <div className="admin-search">
          <label className="field">
            <span>Add an admin</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search students by name, email or student ID"
            />
          </label>
          {words.length > 0 && (
            <ul className="people">
              {users === null && <li className="muted">Loading users…</li>}
              {users && matches.length === 0 && <li className="muted">Nobody matches “{query}”.</li>}
              {matches.map((u) => (
                <li key={u.id}>
                  <span className="user-avatar" aria-hidden="true">
                    {initials(u.name)}
                  </span>
                  <span className="people-name">
                    {u.name}
                    <small>
                      {u.email}
                      {u.studentId && ` · ${u.studentId}`} · {roleLabel(u.role)}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={busy}
                    onClick={() =>
                      change(
                        () => api.post(`/clubs/${club.id}/admins`, { userId: u.id }),
                        `${u.name} is now an admin of ${club.name}.`
                      )
                    }
                  >
                    Make admin
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Notice>{error}</Notice>
    </section>
  );
}
