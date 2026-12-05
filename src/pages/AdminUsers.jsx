import { useCallback, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { roleLabel } from "../utils";
import Notice from "../components/Notice";

const ROLES = ["STUDENT", "CLUB_ADMIN", "SUPER_ADMIN"];

export default function AdminUsers() {
  const { user: me } = useAuth();
  const loader = useCallback(() => api.get("/admin/users"), []);
  const { data: users, error: loadError, reload } = useLoad(loader);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const error = actionError || loadError;

  const changeRole = async (target, role) => {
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

  return (
    <>
      <h1>Users</h1>
      <p className="muted">Promote students to club admin so they can create clubs and events.</p>
      <Notice>{error}</Notice>
      <Notice type="success">{notice}</Notice>
      {users === null && !error && <p className="empty">Loading users…</p>}
      {users && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{u.email}</td>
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
  );
}
