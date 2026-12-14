import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";
import { useLoad } from "../../useLoad";
import { formatShort, isPast, toInputValue } from "../../utils";
import EventRow from "../../components/EventRow";
import Notice from "../../components/Notice";
import EventForm from "./EventForm";

const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();

/**
 * The club's events. Club admins create and run them; super admins (`oversee`) only look,
 * see who registered, and can remove an event that breaks the rules.
 */
export default function ManageEvents({ club, notify, oversee = false }) {
  const loader = useCallback(() => api.get(`/events?clubId=${club.id}`), [club.id]);
  const { data: events, error: loadError, reload } = useLoad(loader);
  const [editing, setEditing] = useState(null); // null: form closed, {}: new event, event: editing it
  const [extending, setExtending] = useState(null); // { id, value }
  const [postponing, setPostponing] = useState(null); // { id, eventDate, registrationDeadline, reason }
  const [cancelling, setCancelling] = useState(null); // { id, reason }
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;

  const run = async (action, message) => {
    setActionError("");
    try {
      await action();
      notify(message);
      reload();
      return true;
    } catch (err) {
      setActionError(err.message);
      return false;
    }
  };

  const save = async (payload) => {
    if (editing.id) await api.put(`/events/${editing.id}`, payload);
    else await api.post("/events", payload);
    notify(editing.id ? "Event updated." : "Event created. Students can now register.");
    setEditing(null);
    reload();
  };

  const startExtend = (event) => {
    const later = new Date(Math.min(new Date(inDays(3)).getTime(), new Date(event.eventDate).getTime() - 3600000));
    setExtending({ id: event.id, value: toInputValue(later.toISOString()), max: toInputValue(event.eventDate) });
  };

  // Questions used in this club's other events, offered as suggestions in the event form.
  const pastQuestions = [];
  const seenLabels = new Set();
  for (const e of events ?? []) {
    for (const f of e.fields) {
      const key = f.label.toLowerCase();
      if (!seenLabels.has(key)) {
        seenLabels.add(key);
        pastQuestions.push({ label: f.label, type: f.type, options: f.options });
      }
    }
  }

  const upcoming = (events ?? []).filter((e) => !isPast(e.eventDate));
  const past = (events ?? []).filter((e) => isPast(e.eventDate)).reverse();

  const actions = (event) => {
    const finished = isPast(event.eventDate);
    if (postponing?.id === event.id) {
      return (
        <form
          className="inline-form wide"
          onSubmit={async (e) => {
            e.preventDefault();
            if (new Date(postponing.eventDate) <= new Date(event.eventDate)) {
              setActionError(`Choose a date after the current one (${formatShort(event.eventDate)}).`);
              return;
            }
            if (postponing.endDate && new Date(postponing.endDate) <= new Date(postponing.eventDate)) {
              setActionError("The event must end after it starts.");
              return;
            }
            const ok = await run(
              () =>
                api.put(`/events/${event.id}/postpone`, {
                  eventDate: new Date(postponing.eventDate).toISOString(),
                  endDate: postponing.endDate ? new Date(postponing.endDate).toISOString() : null,
                  registrationDeadline: postponing.registrationDeadline
                    ? new Date(postponing.registrationDeadline).toISOString()
                    : null,
                  reason: postponing.reason,
                }),
              `"${event.title}" was postponed. Everyone registered was told the new date.`
            );
            if (ok) setPostponing(null);
          }}
        >
          <p className="inline-form-title">Postpone to a later date. Registrations are kept.</p>
          <label className="field">
            <span>New date and time</span>
            <input
              type="datetime-local"
              required
              value={postponing.eventDate}
              onChange={(e) => setPostponing({ ...postponing, eventDate: e.target.value })}
            />
          </label>
          <label className="field">
            <span>New end time (optional)</span>
            <input
              type="datetime-local"
              min={postponing.eventDate || undefined}
              value={postponing.endDate ?? ""}
              onChange={(e) => setPostponing({ ...postponing, endDate: e.target.value })}
            />
            <small className="hint">Leave empty to keep the same length.</small>
          </label>
          <label className="field">
            <span>Registration closes (optional)</span>
            <input
              type="datetime-local"
              max={postponing.eventDate || undefined}
              value={postponing.registrationDeadline}
              onChange={(e) => setPostponing({ ...postponing, registrationDeadline: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Reason (optional, sent to students)</span>
            <input
              maxLength={300}
              value={postponing.reason}
              placeholder="e.g. The hall is not available that day"
              onChange={(e) => setPostponing({ ...postponing, reason: e.target.value })}
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-small">
              Postpone event
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setPostponing(null)}>
              Back
            </button>
          </div>
        </form>
      );
    }
    if (cancelling?.id === event.id) {
      return (
        <form
          className="inline-form wide"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(
              () => api.put(`/events/${event.id}/cancel`, { reason: cancelling.reason }),
              `"${event.title}" was cancelled. Everyone registered was told.`
            );
            if (ok) setCancelling(null);
          }}
        >
          <p className="inline-form-title">
            Cancel this event? It stays on the site marked “Cancelled”, and the {event.registeredCount}{" "}
            {event.registeredCount === 1 ? "person" : "people"} registered will get a notification.
          </p>
          <label className="field">
            <span>Reason (optional, sent to students)</span>
            <input
              maxLength={300}
              value={cancelling.reason}
              placeholder="e.g. The speaker cannot come"
              onChange={(e) => setCancelling({ ...cancelling, reason: e.target.value })}
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-danger btn-small">
              Cancel event
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setCancelling(null)}>
              Back
            </button>
          </div>
        </form>
      );
    }
    if (event.cancelled) {
      return (
        <>
          <PeopleLink event={event} />
          <button
            type="button"
            className="btn btn-danger btn-small"
            onClick={() =>
              window.confirm(`Delete "${event.title}" for good? Its ${event.ticketed ? "sold tickets" : "registrations"} will be deleted too.`) &&
              run(() => api.del(`/events/${event.id}`), "Event deleted.")
            }
          >
            Delete
          </button>
        </>
      );
    }
    if (oversee) {
      return (
        <>
          <PeopleLink event={event} />
          <button
            type="button"
            className="btn btn-danger btn-small"
            onClick={() =>
              window.confirm(
                `Remove "${event.title}" from ${club.name}? Its registrations will be deleted and registered students will be told. This cannot be undone.`
              ) && run(() => api.del(`/events/${event.id}`), "Event removed.")
            }
          >
            Remove
          </button>
        </>
      );
    }
    if (extending?.id === event.id) {
      return (
        <form
          className="inline-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(
              () =>
                api.put(`/events/${event.id}/registration`, {
                  registrationDeadline: new Date(extending.value).toISOString(),
                }),
              `Registration for "${event.title}" is open again.`
            );
            if (ok) setExtending(null);
          }}
        >
          <label className="field">
            <span>Keep registration open until</span>
            <input
              type="datetime-local"
              required
              max={extending.max}
              value={extending.value}
              onChange={(e) => setExtending({ ...extending, value: e.target.value })}
            />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary btn-small">
              Save
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setExtending(null)}>
              Cancel
            </button>
          </div>
        </form>
      );
    }
    return (
      <>
        <PeopleLink event={event} />
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(event)}>
          Edit
        </button>
        {!finished && (
          <button
            type="button"
            className={event.featured ? "btn btn-feature on btn-small" : "btn btn-feature btn-small"}
            aria-pressed={event.featured}
            title="Show this event in the Spotlight on the home page. One event per club at a time."
            onClick={() =>
              run(
                () => api.put(`/events/${event.id}/feature`, { featured: !event.featured }),
                event.featured
                  ? `"${event.title}" is no longer in the Spotlight.`
                  : `"${event.title}" is now in the Spotlight on the home page.`
              )
            }
          >
            {event.featured ? "★ In Spotlight" : "☆ Add to Spotlight"}
          </button>
        )}
        {!finished && event.registrationOpen && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() =>
              window.confirm(`Close registration for "${event.title}" now? You can extend it again later.`) &&
              run(() => api.put(`/events/${event.id}/registration`, { closeNow: true }), "Registration closed.")
            }
          >
            Close registration
          </button>
        )}
        {!finished && !event.registrationOpen && !event.full && (
          <button type="button" className="btn btn-primary btn-small" onClick={() => startExtend(event)}>
            Extend registration
          </button>
        )}
        {!finished && event.full && (
          <span className="full-note" title="Registration closed by itself when the last place was taken">
            Full: registration closed. Edit the event to raise the maximum registrations.
          </span>
        )}
        {!finished && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              setCancelling(null);
              setExtending(null);
              setPostponing({
                id: event.id,
                eventDate: toInputValue(new Date(new Date(event.eventDate).getTime() + 7 * 86400000).toISOString()),
                registrationDeadline: "",
                reason: "",
              });
            }}
          >
            Postpone
          </button>
        )}
        {!finished && (
          <button
            type="button"
            className="btn btn-danger btn-small"
            onClick={() => {
              setPostponing(null);
              setExtending(null);
              setCancelling({ id: event.id, reason: "" });
            }}
          >
            Cancel event
          </button>
        )}
        <button
          type="button"
          className="btn btn-danger btn-small"
          onClick={() =>
            window.confirm(
              finished
                ? `Delete "${event.title}"? Its ${event.ticketed ? "sold tickets" : "registrations"} will be deleted too. This cannot be undone.`
                : `Delete "${event.title}" completely? Registered students are told, and its registrations are deleted. To keep it on the site marked "Cancelled", use "Cancel event" instead.`
            ) &&
            run(() => api.del(`/events/${event.id}`), "Event deleted.")
          }
        >
          Delete
        </button>
      </>
    );
  };

  return (
    <>
      {editing ? (
        <section className="panel">
          <h2 className="panel-title">{editing.id ? `Edit "${editing.title}"` : "New event"}</h2>
          <EventForm
            key={editing.id || "new"}
            event={editing.id ? editing : null}
            clubId={club.id}
            pastQuestions={pastQuestions}
            onSubmit={save}
            onCancel={() => setEditing(null)}
          />
        </section>
      ) : oversee ? (
        <p className="muted oversee-note">
          Events are created and run by the club's admins. You can see every event and its registrations, and remove an
          event if it breaks the rules.
        </p>
      ) : (
        <div className="toolbar">
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
            + New event
          </button>
        </div>
      )}

      <Notice>{error}</Notice>
      {events === null && !error && <p className="empty">Loading events…</p>}

      <h2 className="section-title">Upcoming events</h2>
      {events && upcoming.length === 0 && (
        <p className="empty">{oversee ? "No upcoming events." : "No upcoming events. Create one with “New event”."}</p>
      )}
      <div className="agenda">
        {upcoming.map((event) => (
          <EventRow key={event.id} event={event}>
            {actions(event)}
          </EventRow>
        ))}
      </div>

      {past.length > 0 && (
        <>
          <h2 className="section-title">Past events</h2>
          <div className="agenda">
            {past.map((event) => (
              <EventRow key={event.id} event={event}>
                {actions(event)}
              </EventRow>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Ticketed events show their ticket sales; free ones the people who registered. */
function PeopleLink({ event }) {
  return event.ticketed ? (
    <Link to={`/manage/events/${event.id}/tickets`} className="btn btn-ghost btn-small">
      Tickets ({event.registeredCount})
    </Link>
  ) : (
    <Link to={`/manage/events/${event.id}/registrations`} className="btn btn-ghost btn-small">
      Registrations ({event.registeredCount})
    </Link>
  );
}
