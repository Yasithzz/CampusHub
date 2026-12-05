import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { roleLabel } from "../utils";
import EventRow from "../components/EventRow";
import Notice from "../components/Notice";

export default function MySpace() {
  const { user } = useAuth();
  const loader = useCallback(async () => {
    const [events, clubs] = await Promise.all([api.get("/me/events"), api.get("/me/clubs")]);
    return { events, clubs };
  }, []);
  const { data, error: loadError, reload } = useLoad(loader);
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;
  const events = data?.events;
  const clubs = data?.clubs;

  const cancel = async (id) => {
    setActionError("");
    try {
      await api.del(`/events/${id}/register`);
      reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <>
      <h1>My space</h1>
      <p className="muted">
        Signed in as {user.name} ({user.email}), {roleLabel(user.role)}.
      </p>
      <Notice>{error}</Notice>

      <h2 className="section-title">Events I'm registered for</h2>
      {events?.length === 0 && (
        <p className="empty">
          You haven't registered for anything yet. <Link to="/events">Find an event</Link>.
        </p>
      )}
      <div className="agenda">
        {events?.map((event) => (
          <EventRow key={event.id} event={event}>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => cancel(event.id)}>
              Cancel registration
            </button>
          </EventRow>
        ))}
      </div>

      <h2 className="section-title">My clubs</h2>
      {clubs?.length === 0 && (
        <p className="empty">
          You haven't joined a club yet. <Link to="/clubs">Browse clubs</Link>.
        </p>
      )}
      <ul className="plain-list">
        {clubs?.map((club) => (
          <li key={club.id}>
            <Link to={`/events?club=${club.id}`}>{club.name}</Link>
            <span className="muted"> {club.memberCount} members</span>
          </li>
        ))}
      </ul>
    </>
  );
}
