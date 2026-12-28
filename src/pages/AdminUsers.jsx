import { Fragment, useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { namesList, roleLabel } from "../utils";
import Avatar from "../components/Avatar";
import Notice from "../components/Notice";
import PhotoBanner from "../components/PhotoBanner";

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
  // The user whose clubs are being chosen, and the clubs ticked so far.
  const [picking, setPicking] = useState(null);
  const [picked, setPicked] = useState([]);
  const [clubQuery, setClubQuery] = useState("");
  const error = actionError || loadError;

  const act = async (action, message) => {
    try {
      await action();
      setActionError("");
      setNotice(message);
      reload();
      return true;
    } catch (e) {
      setNotice("");
      setActionError(e.message);
      return false;
    }
  };

  const openPicker = (target) => {
    setPicking(target.id);
    setPicked(target.adminOf.map((c) => c.id));
    setClubQuery("");
  };

  const closePicker = () => setPicking(null);

  const togglePicked = (id) => setPicked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const saveClubs = (target) => {
    if (picked.length === 0) {
      setNotice("");
      setActionError(`Choose at least one club for ${target.name}.`);
      return;
    }
    if (target.role === "SUPER_ADMIN" && !window.confirm(`Make ${target.name} a club admin? They will only manage the clubs you chose.`)) {
      return;
    }
    act(
      () => api.put(`/admin/users/${target.id}/role`, { role: "CLUB_ADMIN", clubIds: picked }),
      `${target.name} is now a club admin of ${namesList((clubs ?? []).filter((c) => picked.includes(c.id)))}.`
    ).then((ok) => ok && closePicker());
  };

  const changeRole = (target, role) => {
    if (role === "CLUB_ADMIN") {
      openPicker(target);
      return;
    }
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
      <PhotoBanner image="/images/hero-campus.webp">
        <h1>Users</h1>
        <p className="lead">
          Find people by name, email or student ID. To make a student a club admin, choose Club admin and pick the
          clubs they will run.
        </p>
      </PhotoBanner>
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
                    <Fragment key={u.id}>
                    <tr className={picking === u.id ? "row-open" : undefined}>
                      <td>
                        <span className="user-cell">
                          <Avatar name={u.name} imageId={u.avatarId} />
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
                          value={picking === u.id ? "CLUB_ADMIN" : u.role}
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
                            {clubs?.length > 0 && picking !== u.id && (
                              <button type="button" className="link-btn" onClick={() => openPicker(u)}>
                                {u.adminOf.length ? "Change clubs" : "+ Choose clubs"}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                    {picking === u.id && (
                      <tr className="pick-row">
                        <td colSpan={5}>
                          <ClubPicker
                            user={u}
                            clubs={clubs ?? []}
                            picked={picked}
                            query={clubQuery}
                            onQuery={setClubQuery}
                            onToggle={togglePicked}
                            onSave={() => saveClubs(u)}
                            onCancel={closePicker}
                          />
                        </td>
                      </tr>
                    )}
                    </Fragment>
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

function ClubPicker({ user, clubs, picked, query, onQuery, onToggle, onSave, onCancel }) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = clubs.filter((c) => words.every((w) => c.name.toLowerCase().includes(w)));
  return (
    <div className="club-picker" role="group" aria-label={`Clubs ${user.name} will run`}>
      <div className="club-picker-head">
        <strong>Which clubs will {user.name} run?</strong>
        <span className="muted">They can manage only the clubs you tick here.</span>
      </div>
      {clubs.length === 0 ? (
        <p className="muted">
          There are no clubs yet. <Link to="/manage">Create a club</Link> first.
        </p>
      ) : (
        <>
          {clubs.length > 6 && (
            <input
              type="search"
              className="club-picker-search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder="Find a club"
              aria-label="Find a club"
            />
          )}
          <div className="club-picker-list">
            {shown.map((c) => (
              <label key={c.id} className={picked.includes(c.id) ? "pick on" : "pick"}>
                <input type="checkbox" checked={picked.includes(c.id)} onChange={() => onToggle(c.id)} />
                {c.name}
              </label>
            ))}
            {shown.length === 0 && <span className="muted">No clubs match “{query}”.</span>}
          </div>
        </>
      )}
      <div className="club-picker-actions">
        <button type="button" className="btn btn-primary btn-small" onClick={onSave} disabled={picked.length === 0}>
          {user.role === "CLUB_ADMIN" ? "Save clubs" : "Make club admin"}
          {picked.length > 0 && ` (${picked.length})`}
        </button>
        <button type="button" className="btn btn-ghost btn-small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
