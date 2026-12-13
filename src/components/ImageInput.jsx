import { useState } from "react";
import { imageUrl } from "../api";
import { uploadImage } from "../images";

/** Picks a picture, uploads it straight away and reports its id through onChange. */
export default function ImageInput({ label, value, onChange, hint, shape = "wide" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange(await uploadImage(file));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span>{label}</span>
      <div className={`image-input image-input-${shape}`}>
        {value ? (
          <img src={imageUrl(value)} alt="" />
        ) : (
          <div className="image-input-empty">{busy ? "Uploading…" : "No image yet"}</div>
        )}
        <label className={`btn btn-small ${value ? "btn-ghost" : "btn-primary"} image-input-btn`}>
          {busy ? "Uploading…" : value ? "Change image" : "Choose image"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={choose}
            disabled={busy}
            className="visually-hidden"
          />
        </label>
      </div>
      {hint && <small className="hint">{hint}</small>}
      {error && (
        <small className="field-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
