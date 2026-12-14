import { useState } from "react";
import { formatShort, toInputValue } from "../../utils";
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

export default function EventForm({ event, clubId, onSubmit, onCancel, pastQuestions }) {
  const [values, setValues] = useState(() => fromEvent(event));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });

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
        fields: values.fields.map((f) => ({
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

      <div className="form-full field-row two">
        <label className="field">
          <span>Venue</span>
          <input required maxLength={150} value={values.venue} onChange={set("venue")} />
        </label>
        <label className="field">
          <span>Maximum registrations</span>
          <input type="number" min={1} max={100000} required value={values.capacity} onChange={set("capacity")} />
        </label>
      </div>

      <div className="form-full">
        <label className="field deadline-field">
          <span>Registration closes</span>
          <input
            type="datetime-local"
            max={values.eventDate || undefined}
            value={values.registrationDeadline}
            onChange={set("registrationDeadline")}
          />
          <small className="hint">Optional. Leave empty to keep registration open until the event starts.</small>
        </label>
      </div>

      <div className="form-full">
        <FieldBuilder
          fields={values.fields}
          pastQuestions={pastQuestions}
          onChange={(fields) => setValues((v) => ({ ...v, fields }))}
        />
      </div>

      <div className="form-full">
        <Notice>{error}</Notice>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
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
