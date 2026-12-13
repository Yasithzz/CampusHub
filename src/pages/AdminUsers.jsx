import { useCallback, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { initials, roleLabel } from "../utils";
import Notice from "../components/Notice";

const ROLES = ["STUDENT", "CLUB_ADMIN", "SUPER_ADMIN"];

export default function AdminUsers() {
  const { user: me } = useAuth();
  const loader = useCallback(() => api.get("/admin/users"), []);
  const { data: users, error: loadError, reload } = useLoad(loader);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const error = actionError || loadError;

  const changeRole = async (target, role) => {
    if (role === "SUPER_ADMIN" && !window.confirm(`Make ${target.name} a super admin? They will be able to manage everything.`)) {
      return;
    }
    try {
      await api.put(`/admin/users/${target.id}/role`, { role });
      setActionError("");
      setNotice(`${target.name} is now ${roleLabel(role)}.`);
      reload();
    } catch (e) {
      setNotice("");
      setActionError(e.message);
    }
  };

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
        <p className="lead">Find people by name, email or student ID and choose what they can do.</p>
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
                          value={u.role}
                          disabled={u.id === me.id}
                          onChange={(e) => changeRole(u, e.target.value)}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {roleLabel(r)}
                            </option>
                          ))}
                        </select>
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
