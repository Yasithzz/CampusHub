import { useState } from "react";
import { imageUrl } from "../../api";
import { uploadImage } from "../../images";
import { formatShort, toInputValue } from "../../utils";
import Icon from "../../components/Icon";
import ImageInput from "../../components/ImageInput";
import Notice from "../../components/Notice";
import FieldBuilder from "./FieldBuilder";
import { newKey } from "./fields";

const fromEvent = (event) => ({
  title: event?.title ?? "",
  description: event?.description ?? "",
  imageId: event?.imageId ?? "",
  eventDate: toInputValue(event?.eventDate),
  endDate: toInputValue(event?.endDate),
  venue: event?.venue ?? "",
  capacity: event?.capacity ?? 50,
  registrationDeadline: event?.id ? toInputValue(event.registrationDeadline) : "",
  photoIds: event?.photoIds ?? [],
  ticketed: Boolean(event?.ticketed),
  ticketTypes: event?.ticketTypes?.length
    ? event.ticketTypes.map((t) => ({
        key: newKey(),
        id: t.id,
        title: t.title,
        price: String(t.price),
        admits: String(t.admits ?? 1),
        limit: t.limit ? String(t.limit) : "",
        sold: t.limit ? t.limit - t.left : 0,
      }))
    : [{ key: newKey(), title: "Single", price: "", admits: "1", limit: "" }],
  fields: (event?.fields ?? []).map((f) => ({
    key: newKey(),
    id: f.id,
    label: f.label,
    type: f.type,
    required: f.required,
    optionsText: f.options.join("\n"),
  })),
});

const toIso = (local) => (local ? new Date(local).toISOString() : null);
const MAX_PHOTOS = 8;
const MAX_TICKET_TYPES = 6;
const MAX_ADMITS = 20;
const blankType = () => ({ key: newKey(), title: "", price: "", admits: "1", limit: "" });
const wholeIn = (value, min, max) => Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;

export default function EventForm({ event, clubId, onSubmit, onCancel, pastQuestions }) {
  const [values, setValues] = useState(() => fromEvent(event));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });
  const sold = event?.id ? event.registeredCount : 0;

  const addPhotos = async (e) => {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - values.photoIds.length);
    e.target.value = "";
    if (files.length === 0) return;
    setUploading(true);
    setError("");
    try {
      for (const file of files) {
        const id = await uploadImage(file);
        setValues((v) => ({ ...v, photoIds: [...v.photoIds, id].slice(0, MAX_PHOTOS) }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const setType = (key, changes) =>
    setValues((v) => ({ ...v, ticketTypes: v.ticketTypes.map((t) => (t.key === key ? { ...t, ...changes } : t)) }));

  const submit = async (e) => {
    e.preventDefault();
    if (!values.imageId) {
      setError("Add an image for the event.");
      return;
    }
    // Checked here, with plain words, instead of the browser's own "Value must be … or later".
    const now = Date.now();
    const isNew = !event?.id;
    const startsChanged = isNew || values.eventDate !== fromEvent(event).eventDate;
    if (startsChanged && new Date(values.eventDate).getTime() <= now) {
      setError(`The event date and time has already passed. Choose a time after now (${formatShort(new Date().toISOString())}).`);
      return;
    }
    if (values.endDate && new Date(values.endDate) <= new Date(values.eventDate)) {
      setError("The event must end after it starts.");
      return;
    }
    if (values.registrationDeadline && values.registrationDeadline > values.eventDate) {
      setError("Registration must close before the event starts.");
      return;
    }
    if (isNew && values.registrationDeadline && new Date(values.registrationDeadline).getTime() <= now) {
      setError("The registration closing time has already passed. Choose a later time, or leave it empty.");
      return;
    }
    if (values.ticketed) {
      if (values.ticketTypes.length === 0) {
        setError("Add at least one ticket type with its price.");
        return;
      }
      const bad = values.ticketTypes.find((t) => !t.title.trim() || !(Number(t.price) >= 1));
      if (bad) {
        setError(!bad.title.trim() ? "Give each ticket type a name, e.g. Single or Couple package." : `Enter a price of at least LKR 1 for "${bad.title}".`);
        return;
      }
      const badAdmits = values.ticketTypes.find((t) => !wholeIn(t.admits, 1, MAX_ADMITS));
      if (badAdmits) {
        setError(`"${badAdmits.title}" must let in between 1 and ${MAX_ADMITS} people.`);
        return;
      }
      const badLimit = values.ticketTypes.find((t) => t.limit !== "" && !wholeIn(t.limit, Math.max(1, t.sold ?? 0), 100000));
      if (badLimit) {
        setError(
          badLimit.sold > 0 && Number(badLimit.limit) < badLimit.sold
            ? `${badLimit.sold} "${badLimit.title}" tickets are already sold, so its limit can't be lower.`
            : `Enter a whole number of at least 1 as the limit for "${badLimit.title}", or leave it empty.`
        );
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit({
        title: values.title,
        description: values.description,
        imageId: values.imageId,
        eventDate: toIso(values.eventDate),
        endDate: toIso(values.endDate),
        venue: values.venue,
        capacity: Number(values.capacity),
        registrationDeadline: toIso(values.registrationDeadline),
        photoIds: values.photoIds,
        ticketed: values.ticketed,
        ticketTypes: values.ticketed
          ? values.ticketTypes.map((t) => ({
              ...(t.id ? { id: t.id } : {}),
              title: t.title.trim(),
              price: Number(t.price),
              admits: Number(t.admits),
              ...(t.limit !== "" ? { limit: Number(t.limit) } : {}),
            }))
          : [],
        fields: (values.ticketed ? [] : values.fields).map((f) => ({
          ...(f.id ? { id: f.id } : {}),
          label: f.label,
          type: f.type,
          required: f.required,
          options:
            f.type === "select"
              ? f.optionsText
                  .split("\n")
                  .map((o) => o.trim())
                  .filter(Boolean)
              : [],
        })),
        clubId,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form-grid">
      <div className="form-col">
        <label className="field">
          <span>Event title</span>
          <input required maxLength={150} value={values.title} onChange={set("title")} />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea rows={5} maxLength={2000} value={values.description} onChange={set("description")} />
        </label>
      </div>
      <div className="form-col">
        <ImageInput
          label="Event image"
          value={values.imageId}
          onChange={(id) => setValues((v) => ({ ...v, imageId: id }))}
          recommended="1600 × 900 px (16 : 9)"
          hint="Shown on the event card and event page."
        />
      </div>

      <div className="form-full field-row two">
        <label className="field">
          <span>Starts</span>
          <input
            type="datetime-local"
            required
            value={values.eventDate}
            onChange={(e) => {
              const eventDate = e.target.value;
              // Keep the same length when the start moves; suggest two hours for a new event.
              setValues((v) => {
                const length = v.endDate && v.eventDate ? new Date(v.endDate) - new Date(v.eventDate) : 2 * 3600000;
                const endDate = eventDate ? toInputValue(new Date(new Date(eventDate).getTime() + Math.max(length, 0)).toISOString()) : v.endDate;
                return { ...v, eventDate, endDate };
              });
            }}
          />
          <small className="hint">Must be later than now.</small>
        </label>
        <label className="field">
          <span>Ends</span>
          <input
            type="datetime-local"
            required
            min={values.eventDate || undefined}
            value={values.endDate}
            onChange={set("endDate")}
          />
          <small className="hint">It shows as happening now until this time.</small>
        </label>
      </div>

      <div className="form-full">
        <div className="field">
          <span>More photos (optional)</span>
          <ul className="photo-strip">
            {values.photoIds.map((id) => (
              <li key={id}>
                <img src={imageUrl(id)} alt="" />
                <button
                  type="button"
                  className="photo-remove"
                  aria-label="Remove this photo"
                  onClick={() => setValues((v) => ({ ...v, photoIds: v.photoIds.filter((p) => p !== id) }))}
                >
                  ×
                </button>
              </li>
            ))}
            {values.photoIds.length < MAX_PHOTOS && (
              <li>
                <label className={`photo-add${uploading ? " is-busy" : ""}`}>
                  <Icon name="images" size={22} />
                  <span>{uploading ? "Uploading…" : "Add photos"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={uploading}
                    onChange={addPhotos}
                    className="visually-hidden"
                  />
                </label>
              </li>
            )}
          </ul>
          <small className="hint">
            Up to {MAX_PHOTOS} more pictures for the event page: the venue, performers, last year's event…
          </small>
        </div>
      </div>

      <fieldset className="form-full kind-pick">
        <legend>How do students get in?</legend>
        <div className="kind-options">
          {[
            [false, "Free registration", "Students register for free and can answer your questions.", "check"],
            [true, "Sell tickets", "Students buy tickets online and show a QR code at the door.", "ticket"],
          ].map(([ticketed, label, text, icon]) => (
            <label key={label} className={values.ticketed === ticketed ? "kind-option chosen" : "kind-option"}>
              <input
                type="radio"
                name="ticketed"
                checked={values.ticketed === ticketed}
                disabled={sold > 0 && Boolean(event?.ticketed) !== ticketed}
                onChange={() => setValues((v) => ({ ...v, ticketed }))}
              />
              <span className="kind-icon" aria-hidden="true">
                <Icon name={icon} size={22} />
              </span>
              <span className="kind-text">
                <strong>{label}</strong>
                <small>{text}</small>
              </span>
            </label>
          ))}
        </div>
        {sold > 0 && (
          <small className="hint block">
            {event.ticketed ? `${sold} tickets are already sold, so this event keeps selling tickets.` : `${sold} people already registered, so this event stays free.`}
          </small>
        )}
      </fieldset>

      {values.ticketed && (
        <div className="form-full ticket-types">
          <div className="ticket-types-head">
            <span>Ticket types and prices</span>
            <small className="hint">
              For example: Single LKR 1,500 for 1 person · Couple package LKR 2,500 for 2 people. Leave the limit empty to
              sell a type until the venue is full.
            </small>
          </div>
          <div className="ticket-type-cols" aria-hidden="true">
            <span>Name</span>
            <span>Price</span>
            <span>People per ticket</span>
            <span>Limit (optional)</span>
          </div>
          {values.ticketTypes.map((t, i) => (
            <div key={t.key} className="ticket-type-row">
              <label className="field">
                <span className="sr-only">Ticket {i + 1} name</span>
                <input
                  maxLength={60}
                  placeholder="Ticket name, e.g. Couple package"
                  value={t.title}
                  onChange={(e) => setType(t.key, { title: e.target.value })}
                />
              </label>
              <label className="field price-field">
                <span className="sr-only">Ticket {i + 1} price</span>
                <span className="price-prefix" aria-hidden="true">LKR</span>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Price"
                  value={t.price}
                  onChange={(e) => setType(t.key, { price: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="col-label">People per ticket</span>
                <input
                  type="number"
                  min={1}
                  max={MAX_ADMITS}
                  inputMode="numeric"
                  aria-label={`People let in by one ${t.title || `ticket ${i + 1}`}`}
                  value={t.admits}
                  onChange={(e) => setType(t.key, { admits: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="col-label">Limit (optional)</span>
                <input
                  type="number"
                  min={Math.max(1, t.sold ?? 0)}
                  max={100000}
                  inputMode="numeric"
                  placeholder="No limit"
                  aria-label={`Most ${t.title || `ticket ${i + 1}`} tickets to sell`}
                  value={t.limit}
                  onChange={(e) => setType(t.key, { limit: e.target.value })}
                />
              </label>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={values.ticketTypes.length === 1}
                onClick={() => setValues((v) => ({ ...v, ticketTypes: v.ticketTypes.filter((x) => x.key !== t.key) }))}
              >
                Remove
              </button>
            </div>
          ))}
          {values.ticketTypes.length < MAX_TICKET_TYPES && (
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => setValues((v) => ({ ...v, ticketTypes: [...v.ticketTypes, blankType()] }))}
            >
              + Add ticket type
            </button>
          )}
        </div>
      )}

      <div className="form-full field-row two">
        <label className="field">
          <span>Venue</span>
          <input required maxLength={150} value={values.venue} onChange={set("venue")} />
        </label>
        <label className="field">
          <span>{values.ticketed ? "Maximum people (venue capacity)" : "Maximum registrations"}</span>
          <input type="number" min={Math.max(1, sold)} max={100000} required value={values.capacity} onChange={set("capacity")} />
          {values.ticketed && (
            <small className="hint">
              {Math.max(Number(values.capacity) - sold, 0)} places free{sold > 0 ? `, ${sold} taken` : ""}. Every person a ticket lets
              in takes a place, so a couple package takes 2.
            </small>
          )}
        </label>
      </div>

      <div className="form-full">
        <label className="field deadline-field">
          <span>{values.ticketed ? "Ticket sales close" : "Registration closes"}</span>
          <input
            type="datetime-local"
            max={values.eventDate || undefined}
            value={values.registrationDeadline}
            onChange={set("registrationDeadline")}
          />
          <small className="hint">
            Optional. Leave empty to keep {values.ticketed ? "selling tickets" : "registration open"} until the event starts.
          </small>
        </label>
      </div>

      {!values.ticketed && (
        <div className="form-full">
          <FieldBuilder
            fields={values.fields}
            pastQuestions={pastQuestions}
            onChange={(fields) => setValues((v) => ({ ...v, fields }))}
          />
        </div>
      )}

      <div className="form-full">
        <Notice>{error}</Notice>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || uploading}>
            {busy ? "Saving…" : event?.id ? "Save changes" : "Create event"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}
