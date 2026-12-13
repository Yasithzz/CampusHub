import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { initials, roleLabel } from "../utils";
import Notice from "../components/Notice";

const ROLES = ["STUDENT", "CLUB_ADMIN", "SUPER_ADMIN"];

export default function AdminUsers() {
  const { user: me } = useAuth();
  const loader = useCallback(() => api.get("/admin/users"), []);
  const loadClubs = useCallback(() => api.get("/clubs"), []);
  const { data: clubs } = useLoad(loadClubs);
  const { data: users, error: loadError, reload } = useLoad(loader);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const error = actionError || loadError;

  const act = async (action, message) => {
    try {
      await action();
      setActionError("");
      setNotice(message);
      reload();
    } catch (e) {
      setNotice("");
      setActionError(e.message);
    }
  };

  const changeRole = (target, role) => {
    const clubNames = target.adminOf.map((c) => c.name).join(", ");
    const question =
      role === "SUPER_ADMIN"
        ? `Make ${target.name} a super admin? They will be able to manage everything.`
        : clubNames
          ? `Make ${target.name} a student? They will stop being an admin of ${clubNames}.`
          : null;
    if (question && !window.confirm(question)) return;
    act(() => api.put(`/admin/users/${target.id}/role`, { role }), `${target.name} is now a ${roleLabel(role).toLowerCase()}.`);
  };

  const addToClub = (target, club) =>
    act(() => api.post(`/clubs/${club.id}/admins`, { userId: target.id }), `${target.name} is now an admin of ${club.name}.`);

  const removeFromClub = (target, club) =>
    window.confirm(`Remove ${target.name} as an admin of ${club.name}?`) &&
    act(() => api.del(`/clubs/${club.id}/admins/${target.id}`), `${target.name} is no longer an admin of ${club.name}.`);

  const counts = Object.fromEntries(ROLES.map((r) => [r, users?.filter((u) => u.role === r).length ?? 0]));
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (users ?? []).filter(
    (u) =>
      (!roleFilter || u.role === roleFilter) &&
      words.every((w) => [u.name, u.email, u.studentId].some((v) => v.toLowerCase().includes(w)))
  );

  return (
    <>
      <header className="page-head">
        <h1>Users</h1>
        <p className="lead">
          Find people by name, email or student ID. Make a student a club admin by adding them to a club.
        </p>
      </header>
      <Notice>{error}</Notice>
      <Notice type="success">{notice}</Notice>

      {users && (
        <div className="filters">
          <label className="field grow">
            <span>Search users</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a name, email or student ID"
              autoFocus
            />
          </label>
          <div className="field">
            <span>Role</span>
            <div className="chips" role="group" aria-label="Filter by role">
              <button type="button" className={roleFilter === "" ? "chip active" : "chip"} onClick={() => setRoleFilter("")}>
                All <span>{users.length}</span>
              </button>
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={roleFilter === r ? "chip active" : "chip"}
                  onClick={() => setRoleFilter(r)}
                >
                  {roleLabel(r)} <span>{counts[r]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {users === null && !error && <p className="empty">Loading users…</p>}
      {users && (
        <>
          <p className="result-count" role="status">
            Showing {shown.length} of {users.length} users
          </p>
          {shown.length === 0 ? (
            <p className="empty">No users match “{query}”.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Student ID</th>
                    <th>Role</th>
                    <th>Runs these clubs</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <span className="user-cell">
                          <span className="user-avatar" aria-hidden="true">
                            {initials(u.name)}
                          </span>
                          {u.name}
                          {u.id === me.id && <span className="badge badge-muted">You</span>}
                        </span>
                      </td>
                      <td>{u.email}</td>
                      <td>{u.studentId || <span className="muted">—</span>}</td>
                      <td>
                        <select
                          aria-label={`Role for ${u.name}`}
                          className="role-select"
                          title="To make someone a club admin, add them to a club"
                          value={u.role}
                          disabled={u.id === me.id}
                          onChange={(e) => changeRole(u, e.target.value)}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r} disabled={r === "CLUB_ADMIN"}>
                              {roleLabel(r)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {u.role === "SUPER_ADMIN" ? (
                          <span className="muted">All clubs</span>
                        ) : (
                          <div className="club-chips">
                            {u.adminOf.map((c) => (
                              <span key={c.id} className="club-chip">
                                <Link to={`/manage?club=${c.id}&tab=admins`}>{c.name}</Link>
                                <button
                                  type="button"
                                  aria-label={`Remove ${u.name} as admin of ${c.name}`}
                                  onClick={() => removeFromClub(u, c)}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                            {clubs?.some((c) => !u.adminOf.some((a) => a.id === c.id)) && (
                              <select
                                className="add-club"
                                aria-label={`Make ${u.name} an admin of a club`}
                                value=""
                                onChange={(e) => {
                                  const club = clubs.find((c) => c.id === e.target.value);
                                  if (club) addToClub(u, club);
                                }}
                              >
                                <option value="">+ Add to club…</option>
                                {clubs
                                  .filter((c) => !u.adminOf.some((a) => a.id === c.id))
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                              </select>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
