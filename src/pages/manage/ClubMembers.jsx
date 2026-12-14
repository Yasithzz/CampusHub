import { useCallback, useState } from "react";
import { api } from "../../api";
import { useLoad } from "../../useLoad";
import Avatar from "../../components/Avatar";
import Notice from "../../components/Notice";

/** The students who joined the club. Its admins and super admins can remove a member. */
export default function ClubMembers({ club, onChanged, notify }) {
  const loader = useCallback(() => api.get(`/clubs/${club.id}/members`), [club.id]);
  const { data: members, error: loadError, reload } = useLoad(loader);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;

  const remove = async (member) => {
    if (!window.confirm(`Remove ${member.name} from ${club.name}? They will be told, and can join again later.`)) return;
    setBusyId(member.id);
    setActionError("");
    try {
      await api.del(`/clubs/${club.id}/members/${member.id}`);
      notify(`${member.name} was removed from ${club.name}.`);
      reload();
      onChanged();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (members ?? []).filter((m) =>
    words.every((w) => [m.name, m.email, m.studentId].some((v) => v.toLowerCase().includes(w)))
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Members</h2>
          <p className="muted">
            Students who joined {club.name}. They hear about its new events first. Club admins are members too.
          </p>
        </div>
        {members && <span className="count-pill">{members.length} {members.length === 1 ? "member" : "members"}</span>}
      </div>

      <Notice>{error}</Notice>
      {members === null && !error && <p className="empty">Loading members…</p>}
      {members?.length === 0 && (
        <p className="empty">No members yet. Share the club page so students can find and join it.</p>
      )}

      {members?.length > 0 && (
        <>
          {members.length > 5 && (
            <label className="field member-search">
              <span>Find a member</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a name, email or student ID"
              />
            </label>
          )}
          {shown.length === 0 ? (
            <p className="empty">No members match “{query}”.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Student ID</th>
                    <th>Email</th>
                    <th className="num">Events joined</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <span className="user-cell">
                          <Avatar name={m.name} imageId={m.avatarId} />
                          {m.name}
                          {m.admin && <span className="badge badge-muted">Club admin</span>}
                        </span>
                      </td>
                      <td>{m.studentId || <span className="muted">—</span>}</td>
                      <td>
                        <a href={`mailto:${m.email}`}>{m.email}</a>
                      </td>
                      <td className="num">{m.registrations}</td>
                      <td className="cell-actions">
                        {!m.admin && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            disabled={busyId === m.id}
                            onClick={() => remove(m)}
                          >
                            Remove
                          </button>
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
    </section>
  );
}
