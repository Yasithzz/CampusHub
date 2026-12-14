import { useCallback, useState } from "react";
import { api } from "../../api";
import { useAuth } from "../../auth-context";
import { useLoad } from "../../useLoad";
import { formatShort } from "../../utils";
import Avatar from "../../components/Avatar";
import Notice from "../../components/Notice";

/** Students asking to join. The club's admins approve or decline; super admins can only look. */
function JoinRequests({ club, onChanged, notify }) {
  const { user } = useAuth();
  const decides = club.adminIds.includes(user.id);
  const loader = useCallback(() => api.get(`/clubs/${club.id}/requests`), [club.id]);
  const { data: requests, error: loadError, reload } = useLoad(loader);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;

  const decide = async (person, decision) => {
    setBusyId(person.id);
    setActionError("");
    try {
      await api.post(`/clubs/${club.id}/requests/${person.id}/${decision}`);
      notify(
        decision === "approve"
          ? `${person.name} is now a member of ${club.name}.`
          : `${person.name}'s request was declined.`
      );
      reload();
      onChanged();
    } catch (err) {
      setActionError(err.message);
      reload();
    } finally {
      setBusyId(null);
    }
  };

  if (requests?.length === 0 && !error) return null;
  return (
    <section className="panel requests-panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Waiting to join</h2>
          <p className="muted">
            {decides
              ? "These students asked to join. Approve the ones who belong in the club; each person is told your answer."
              : "These students asked to join. The club's admins approve or decline them."}
          </p>
        </div>
        {requests && <span className="count-pill">{requests.length} waiting</span>}
      </div>
      <Notice>{error}</Notice>
      {requests === null && !error && <p className="empty">Loading requests…</p>}
      {requests?.length > 0 && (
        <ul className="people">
          {requests.map((r) => (
            <li key={r.id}>
              <Avatar name={r.name} imageId={r.avatarId} />
              <span className="people-name">
                {r.name}
                <small>
                  {r.studentId && `${r.studentId} · `}
                  {r.email} · asked {formatShort(r.requestedAt)}
                </small>
              </span>
              {decides && (
                <span className="request-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={busyId === r.id}
                    onClick={() => decide(r, "approve")}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    disabled={busyId === r.id}
                    onClick={() => decide(r, "decline")}
                  >
                    Decline
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Join requests, then the students who joined. Club admins and super admins can remove a member. */
export default function ClubMembers({ club, onChanged, notify }) {
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => {
    setVersion((v) => v + 1);
    onChanged();
  }, [onChanged]);
  return (
    <>
      <JoinRequests club={club} onChanged={changed} notify={notify} />
      <MemberList key={version} club={club} onChanged={onChanged} notify={notify} />
    </>
  );
}

function MemberList({ club, onChanged, notify }) {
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
            Students in {club.name}. They hear about its new events first. Club admins are members too.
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
