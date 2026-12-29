import { useState } from "react";
import Icon from "../../components/Icon";
import ImageInput from "../../components/ImageInput";
import Notice from "../../components/Notice";
import { CLUB_KINDS } from "../../utils";

/** Used both to create a club and to edit its details. Every field but the logo is required. */
export default function ClubForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [values, setValues] = useState({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    contactEmail: initial?.contactEmail ?? "",
    coverImageId: initial?.coverImageId ?? "",
    logoImageId: initial?.logoImageId ?? "",
    kind: initial?.kind ?? "events",
    albumComments: initial?.albumComments ?? true,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!values.coverImageId) {
      setError("Add a cover image for the club.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      // An empty logo is sent as null, which removes it.
      await onSubmit({ ...values, logoImageId: values.logoImageId || null });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="form-grid">
      <fieldset className="form-full kind-pick">
        <legend>What does the club do?</legend>
        <div className="kind-options">
          {CLUB_KINDS.map((k) => (
            <label key={k.value} className={values.kind === k.value ? "kind-option chosen" : "kind-option"}>
              <input
                type="radio"
                name="kind"
                value={k.value}
                checked={values.kind === k.value}
                onChange={set("kind")}
              />
              <span className="kind-icon" aria-hidden="true">
                <Icon name={k.value === "photos" ? "camera" : "calendar"} size={22} />
              </span>
              <span className="kind-text">
                <strong>{k.label}</strong>
                <small>{k.text}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="form-col">
        <label className="field">
          <span>Club name</span>
          <input required maxLength={100} value={values.name} onChange={set("name")} />
        </label>
        <label className="field">
          <span>Contact email</span>
          <input type="email" required maxLength={200} value={values.contactEmail} onChange={set("contactEmail")} />
        </label>
        <label className="field">
          <span>About the club</span>
          <textarea
            rows={6}
            required
            minLength={10}
            maxLength={2000}
            value={values.description}
            onChange={set("description")}
            placeholder="What the club does, who can join, when you meet…"
          />
        </label>
      </div>
      <div className="form-col">
        <ImageInput
          label="Cover image"
          value={values.coverImageId}
          onChange={(id) => setValues((v) => ({ ...v, coverImageId: id }))}
          recommended="1600 × 600 px (wide, about 3 : 1)"
          hint="Shown at the top of the club page."
        />
        <ImageInput
          label="Club logo (optional)"
          square={400}
          value={values.logoImageId}
          onChange={(id) => setValues((v) => ({ ...v, logoImageId: id }))}
          onRemove={() => setValues((v) => ({ ...v, logoImageId: "" }))}
          recommended="400 × 400 px (square)"
          hint="The club's profile picture, shown next to its name. Without one, the club's initials are used."
        />
      </div>
      {initial && values.kind === "photos" && (
        <label className="form-full check-field">
          <input
            type="checkbox"
            checked={values.albumComments}
            onChange={(e) => setValues((v) => ({ ...v, albumComments: e.target.checked }))}
          />
          <span>
            <strong>Let people comment on our albums</strong>
            <small>Likes stay on either way. Club admins can delete any comment.</small>
          </span>
        </label>
      )}
      <div className="form-full">
        <Notice>{error}</Notice>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : submitLabel}
          </button>
          {onCancel && (
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
