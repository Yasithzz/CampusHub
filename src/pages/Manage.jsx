import { useCallback, useState } from "react";
import { api } from "../api";
import { useLoad } from "../useLoad";
import { formatDateTime, toInputValue } from "../utils";
import EventRow from "../components/EventRow";
import Notice from "../components/Notice";

const emptyEvent = { id: null, title: "", description: "", eventDate: "", venue: "", capacity: 50 };

export default function Manage() {
  const loadClubsFn = useCallback(() => api.get("/me/managed/clubs"), []);
  const { data: clubs, error: clubsError, reload: reloadClubs } = useLoad(loadClubsFn);

  const [selected, setSelected] = useState("");
  const clubId = selected || (clubs?.length ? String(clubs[0].id) : "");

  const loadEventsFn = useCallback(
    () => (clubId ? api.get(`/events?clubId=${clubId}`) : Promise.resolve([])),
    [clubId]
  );
  const { data: eventsData, error: eventsError, reload: reloadEvents } = useLoad(loadEventsFn);
  const events = eventsData ?? [];

  const [clubForm, setClubForm] = useState({ name: "", description: "" });
  const [form, setForm] = useState(emptyEvent);
  const [attendees, setAttendees] = useState(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const error = actionError || clubsError || eventsError;

  const report = (message) => {
    setActionError("");
    setNotice(message);
  };

  const createClub = async (e) => {
    e.preventDefault();
    try {
      const club = await api.post("/clubs", clubForm);
      setClubForm({ name: "", description: "" });
      setSelected(String(club.id));
      setForm(emptyEvent);
      setAttendees(null);
      reloadClubs();
      report(`Club "${club.name}" created.`);
    } catch (err) {
      setNotice("");
      setActionError(err.message);
    }
  };

  const saveEvent = async (e) => {
    e.preventDefault();
    const payload = {
      title: form.title,
      description: form.description,
      eventDate: new Date(form.eventDate).toISOString(),
      venue: form.venue,
      capacity: Number(form.capacity),
      clubId,
    };
    try {
      if (form.id) await api.put(`/events/${form.id}`, payload);
      else await api.post("/events", payload);
      report(form.id ? "Event updated." : "Event created.");
      setForm(emptyEvent);
      reloadEvents();
    } catch (err) {
      setNotice("");
      setActionError(err.message);
    }
  };

  const removeEvent = async (event) => {
    if (!window.confirm(`Delete "${event.title}"? Registrations for it will be removed too.`)) return;
    try {
      await api.del(`/events/${event.id}`);
      report("Event deleted.");
      if (attendees?.event.id === event.id) setAttendees(null);
      if (form.id === event.id) setForm(emptyEvent);
      reloadEvents();
    } catch (err) {
      setNotice("");
      setActionError(err.message);
    }
  };

  const showAttendees = async (event) => {
    try {
      const list = await api.get(`/me/managed/events/${event.id}/registrations`);
      setAttendees({ event, list });
    } catch (err) {
      setActionError(err.message);
    }
  };

  const edit = (event) => {
    setForm({
      id: event.id,
      title: event.title,
      description: event.description || "",
      eventDate: toInputValue(event.eventDate),
      venue: event.venue,
      capacity: event.capacity,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  return (
    <>
      <h1>Manage your clubs</h1>
      <Notice>{error}</Notice>
      <Notice type="success">{notice}</Notice>

      {clubs === null && !error && <p className="empty">Loading…</p>}

      <details className="panel" open={clubs?.length === 0}>
        <summary>Create a new club</summary>
        <form onSubmit={createClub}>
          <label className="field">
            <span>Club name</span>
            <input required maxLength={100} value={clubForm.name} onChange={(e) => setClubForm({ ...clubForm, name: e.target.value })} />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea rows={3} maxLength={2000} value={clubForm.description} onChange={(e) => setClubForm({ ...clubForm, description: e.target.value })} />
          </label>
          <button type="submit" className="btn btn-primary">
            Create club
          </button>
        </form>
      </details>

      {clubs?.length > 0 && (
        <>
          <label className="field club-select">
            <span>Club</span>
            <select
              value={clubId}
              onChange={(e) => {
                setSelected(e.target.value);
                setForm(emptyEvent);
                setAttendees(null);
              }}
            >
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <section className="panel" aria-labelledby="event-form-title">
            <h2 id="event-form-title" className="panel-title">
              {form.id ? "Edit event" : "New event"}
            </h2>
            <form onSubmit={saveEvent}>
              <label className="field">
                <span>Title</span>
                <input required maxLength={150} value={form.title} onChange={set("title")} />
              </label>
              <label className="field">
                <span>Description</span>
                <textarea rows={3} maxLength={2000} value={form.description} onChange={set("description")} />
              </label>
              <div className="field-row">
                <label className="field">
                  <span>Date and time</span>
                  <input type="datetime-local" required value={form.eventDate} onChange={set("eventDate")} />
                </label>
                <label className="field">
                  <span>Venue</span>
                  <input required maxLength={150} value={form.venue} onChange={set("venue")} />
                </label>
                <label className="field">
                  <span>Seats</span>
                  <input type="number" min={1} required value={form.capacity} onChange={set("capacity")} />
                </label>
              </div>
              <div className="form-actions">
                <button type="submit" className="btn btn-primary">
                  {form.id ? "Save changes" : "Create event"}
                </button>
                {form.id && (
                  <button type="button" className="btn btn-ghost" onClick={() => setForm(emptyEvent)}>
                    Cancel editing
                  </button>
                )}
              </div>
            </form>
          </section>

          <h2 className="section-title">Events in this club</h2>
          {events.length === 0 && <p className="empty">No events yet. Create the first one above.</p>}
          <div className="agenda">
            {events.map((event) => (
              <EventRow key={event.id} event={event}>
                <button type="button" className="btn btn-ghost btn-small" onClick={() => showAttendees(event)}>
                  Attendees
                </button>
                <button type="button" className="btn btn-ghost btn-small" onClick={() => edit(event)}>
                  Edit
                </button>
                <button type="button" className="btn btn-danger btn-small" onClick={() => removeEvent(event)}>
                  Delete
                </button>
              </EventRow>
            ))}
          </div>

          {attendees && (
            <section className="panel" aria-live="polite">
              <h2 className="panel-title">
                Attendees for {attendees.event.title}{" "}
                <button type="button" className="link-button" onClick={() => setAttendees(null)}>
                  Close
                </button>
              </h2>
              {attendees.list.length === 0 ? (
                <p className="empty">Nobody has registered yet.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Registered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendees.list.map((a) => (
                        <tr key={a.userId}>
                          <td>{a.name}</td>
                          <td>{a.email}</td>
                          <td>{formatDateTime(a.registeredAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
