import { useCallback, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { useNow } from "../useNow";
import { canManageClub, endOf, formatDate, formatShort, formatTime, isLive, isOnNow, isPast, startedAgo, timeRange } from "../utils";
import Gallery from "../components/Gallery";
import AlbumCard from "../components/AlbumCard";
import Notice from "../components/Notice";
import StudentIdInput from "../components/StudentIdInput";
import ShareButton from "../components/ShareButton";

const inputType = { text: "text", number: "number", email: "email", phone: "tel" };

function Question({ field, value, onChange }) {
  const id = `q-${field.id}`;
  const label = (
    <span>
      {field.label}
      {field.required ? <span className="req"> *</span> : <span className="optional"> (optional)</span>}
    </span>
  );
  if (field.type === "textarea") {
    return (
      <label className="field" htmlFor={id}>
        {label}
        <textarea id={id} rows={3} maxLength={1000} required={field.required} value={value} onChange={onChange} />
      </label>
    );
  }
  if (field.type === "select") {
    return (
      <label className="field" htmlFor={id}>
        {label}
        <select id={id} required={field.required} value={value} onChange={onChange}>
          <option value="">Choose…</option>
          {field.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <label className="field" htmlFor={id}>
      {label}
      <input
        id={id}
        type={inputType[field.type] || "text"}
        maxLength={1000}
        required={field.required}
        value={value}
        onChange={onChange}
        autoComplete={field.type === "email" ? "email" : field.type === "phone" ? "tel" : "off"}
      />
    </label>
  );
}

export default function EventDetail() {
  const { id } = useParams();
  const { user, refresh } = useAuth();
  const location = useLocation();

  const loader = useCallback(async () => {
    const event = await api.get(`/events/${id}`);
    const [club, mine, albums] = await Promise.all([
      api.get(`/clubs/${event.clubId}`),
      user && user.role !== "SUPER_ADMIN" ? api.get("/me/events") : Promise.resolve([]),
      api.get(`/albums?eventId=${id}`).catch(() => []),
    ]);
    return { event, club, albums, registered: mine.some((e) => e.id === id) };
  }, [id, user]);
  const { data, error: loadError, reload } = useLoad(loader);
  useNow(); // re-check every half minute whether the event has started

  const [answers, setAnswers] = useState({});
  const [studentId, setStudentId] = useState(""); // only asked of older accounts without one
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  if (!data) {
    return (
      <>
        <Link to="/events" className="back-link">
          ← All events
        </Link>
        <Notice>{loadError}</Notice>
        {!loadError && <p className="empty">Loading event…</p>}
      </>
    );
  }

  const { event, club, albums, registered } = data;
  const live = isLive(event);
  const onNow = isOnNow(event);
  // Only the club's own admins approve showing it as "Happening now".
  const runsClub = Boolean(user && (club.adminIds ?? []).includes(user.id));
  const past = isPast(event.eventDate);
  const left = Math.max(event.capacity - event.registeredCount, 0);
  const photos = club.gallery.filter((p) => p.eventId === event.id);

  const act = async (action, message) => {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      await action();
      setNotice(message);
      setAnswers({});
      reload();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const register = (e) => {
    e.preventDefault();
    act(
      async () => {
        await api.post(`/events/${event.id}/register`, user.studentId ? { answers } : { studentId, answers });
        if (!user.studentId) await refresh();
      },
      "You're registered. See you there!"
    );
  };

  let box;
  if (event.cancelled) {
    box = (
      <p className="box-note">
        This event was cancelled{registered ? ", so your registration no longer counts" : ""}. Look for other events
        from {event.clubName}.
      </p>
    );
  } else if (onNow && runsClub) {
    box = live ? (
      <>
        <p className="box-note live-note">
          <span className="live-dot" aria-hidden="true" />
          <span>
            <strong>Students see this as Happening now</strong> until it ends at{" "}
            {formatTime(endOf(event).toISOString())}.
          </span>
        </p>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          disabled={busy}
          onClick={() => act(() => api.put(`/events/${event.id}/live`, { live: false }), "It no longer shows as happening now.")}
        >
          Stop showing as happening now
        </button>
      </>
    ) : (
      <>
        <p className="box-note live-request">
          <strong>Your event has started</strong> ({startedAgo(event.eventDate)}). Approve it to show students it's
          happening now. Everyone registered is told.
        </p>
        <button
          type="button"
          className="btn btn-live btn-block"
          disabled={busy}
          onClick={() => act(() => api.put(`/events/${event.id}/live`, { live: true }), "Students now see it as happening now.")}
        >
          <span className="live-dot" aria-hidden="true" /> Approve: show as happening now
        </button>
      </>
    );
  } else if (live) {
    box = (
      <p className="box-note live-note">
        <span className="live-dot" aria-hidden="true" />
        <span>
          <strong>Happening now</strong> at {event.venue} until {formatTime(endOf(event).toISOString())}.
          {registered ? " You're registered: have your student ID ready." : ""}
        </span>
      </p>
    );
  } else if (onNow) {
    box = <p className="box-note">This event has started{registered ? ". You're registered" : ""}.</p>;
  } else if (past) {
    box = <p className="box-note">This event has finished.</p>;
  } else if (!user) {
    box = (
      <>
        <p className="box-note">Create a free account or log in to register for this event.</p>
        <div className="box-actions">
          <Link to="/register" state={{ from: location.pathname }} className="btn btn-primary btn-block">
            Create an account
          </Link>
          <Link to="/login" state={{ from: location.pathname }} className="btn btn-ghost btn-block">
            Log in
          </Link>
        </div>
      </>
    );
  } else if (user.role === "SUPER_ADMIN") {
    box = (
      <p className="box-note">
        Super admin accounts look after CampusHub and do not register for events. {event.registeredCount} of{" "}
        {event.capacity} places are taken.
      </p>
    );
  } else if (registered) {
    box = (
      <>
        <p className="box-ok">✓ You're registered for this event.</p>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          disabled={busy}
          onClick={() => act(() => api.del(`/events/${event.id}/register`), "Your registration was cancelled.")}
        >
          Cancel registration
        </button>
      </>
    );
  } else if (left === 0) {
    box = (
      <p className="box-note">
        This event is full, so registration is closed. If someone cancels, a place opens again until registration
        closes.
      </p>
    );
  } else if (!event.registrationOpen) {
    box = <p className="box-note">Registration for this event is closed.</p>;
  } else {
    box = (
      <form onSubmit={register}>
        <p className="box-intro">{user.studentId ? "You are registering as:" : "Fill in your details to register."}</p>
        {user.studentId ? (
          <p className="registrant">
            <span>{user.name}</span>
            <span>Student ID: {user.studentId}</span>
          </p>
        ) : (
          <StudentIdInput value={studentId} onChange={setStudentId} />
        )}
        {event.fields.map((field) => (
          <Question
            key={field.id}
            field={field}
            value={answers[field.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [field.id]: e.target.value })}
          />
        ))}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Registering…" : "Register for this event"}
        </button>
      </form>
    );
  }

  return (
    <>
      <Link to="/events" className="back-link">
        ← All events
      </Link>

      <article className="detail">
        <div className="detail-hero">
          {event.imageId ? <img src={imageUrl(event.imageId)} alt="" /> : <div className="hero-fallback" />}
        </div>

        <div className="detail-grid">
          <div className="detail-main">
            <Link to={`/clubs/${event.clubId}`} className="detail-kicker">
              {event.clubName}
            </Link>
            <h1>{event.title}</h1>
            {event.cancelled && (
              <div className="event-alert cancelled" role="status">
                <strong>This event was cancelled.</strong>
                {event.cancelReason && <span>Reason: {event.cancelReason}</span>}
              </div>
            )}
            {!event.cancelled && event.postponedFrom && !past && (
              <div className="event-alert postponed" role="status">
                <strong>Postponed to {formatShort(event.eventDate)}.</strong>
                <span>
                  It was first planned for {formatShort(event.postponedFrom)}. Registrations were kept.
                  {event.postponeReason && ` Reason: ${event.postponeReason}`}
                </span>
              </div>
            )}
            {canManageClub(user, club) && (
              <p>
                <Link to={`/manage?club=${club.id}`} className="btn btn-ghost btn-small">
                  {user.role === "SUPER_ADMIN" ? "View in club management" : "Manage this event"}
                </Link>
              </p>
            )}
            {event.description ? (
              <p className="detail-desc">{event.description}</p>
            ) : (
              <p className="muted">No description yet.</p>
            )}

            {photos.length > 0 && (
              <section className="section">
                <h2 className="section-title">Photos from this event</h2>
                <Gallery photos={photos} showEvent={false} />
              </section>
            )}

            {albums.length > 0 && (
              <section className="section">
                <h2 className="section-title">Albums from this event</h2>
                <div className="album-grid">
                  {albums.map((album) => (
                    <AlbumCard key={album.id} album={album} showClub />
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="detail-side">
            <div className="card">
              <dl className="facts">
                <div>
                  <dt>Date</dt>
                  <dd>{formatDate(event.eventDate)}</dd>
                </div>
                <div>
                  <dt>Time</dt>
                  <dd>{timeRange(event)}</dd>
                </div>
                <div>
                  <dt>Venue</dt>
                  <dd>{event.venue}</dd>
                </div>
                <div>
                  <dt>Seats</dt>
                  <dd>
                    {left} of {event.capacity} left
                  </dd>
                </div>
                {!past && !event.cancelled && (
                  <div>
                    <dt>Registration</dt>
                    <dd>
                      {event.registrationOpen
                        ? `Open until ${formatShort(event.registrationDeadline)}`
                        : left === 0
                          ? "Closed: the event is full"
                          : "Closed"}
                    </dd>
                  </div>
                )}
              </dl>
              <Notice>{actionError}</Notice>
              <Notice type="success">{notice}</Notice>
              {box}
              {!past && !event.cancelled && (
                <>
                  <p className="share-label">Tell your friends</p>
                  <ShareButton
                    title={event.title}
                    text={`${event.title} by ${event.clubName}, ${formatShort(event.eventDate)} at ${event.venue}. Register on CampusHub:`}
                    path={`/events/${event.id}`}
                  />
                </>
              )}
            </div>
          </aside>
        </div>
      </article>
    </>
  );
}
