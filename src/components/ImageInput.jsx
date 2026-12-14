import { useEffect, useState } from "react";
import { imageUrl } from "../api";
import { MAX_FILE_MB, fetchImageBytes, formatMB, uploadImageWithInfo } from "../images";

const dims = (d) => `${d.width} × ${d.height} px`;

/**
 * Picks a picture, uploads it straight away and reports its id through onChange. Shows its size.
 * `square` (pixels) cuts the picture to a square, for logos. `onRemove` adds a Remove button.
 */
export default function ImageInput({ label, value, onChange, hint, recommended, square, onRemove }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Size details of the picture shown: { id, original?, uploaded: { bytes, width, height } }
  const [info, setInfo] = useState(null);
  const [savedBytes, setSavedBytes] = useState(null); // { id, bytes } for a picture uploaded earlier
  const [savedDims, setSavedDims] = useState(null); // { id, width, height }

  const fresh = info?.id === value ? info : null;

  // For a picture saved earlier, ask the server how big the file is.
  useEffect(() => {
    if (!value || fresh) return undefined;
    let ignore = false;
    fetchImageBytes(value).then((bytes) => {
      if (!ignore) setSavedBytes({ id: value, bytes });
    });
    return () => {
      ignore = true;
    };
  }, [value, fresh]);

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const result = await uploadImageWithInfo(file, square ? { square } : undefined);
      setInfo(result);
      onChange(result.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  let details = null;
  if (fresh) {
    const shrunk = fresh.original.bytes !== fresh.uploaded.bytes || fresh.original.width !== fresh.uploaded.width;
    details = (
      <>
        <span>
          <strong>Uploaded:</strong> {formatMB(fresh.uploaded.bytes)} · {dims(fresh.uploaded)}
        </span>
        {shrunk && (
          <span className="muted">
            Your file: {formatMB(fresh.original.bytes)} · {dims(fresh.original)} (resized automatically)
          </span>
        )}
      </>
    );
  } else if (value) {
    const bytes = savedBytes?.id === value ? savedBytes.bytes : null;
    const size = savedDims?.id === value ? savedDims : null;
    details = (
      <span>
        <strong>Current image:</strong> {bytes ? formatMB(bytes) : "…"}
        {size && ` · ${dims(size)}`}
      </span>
    );
  }

  return (
    <div className="field">
      <span>{label}</span>
      <div className={square ? "image-input image-input-square" : "image-input"}>
        {value ? (
          <img
            src={imageUrl(value)}
            alt=""
            onLoad={(e) => setSavedDims({ id: value, width: e.target.naturalWidth, height: e.target.naturalHeight })}
          />
        ) : (
          <div className="image-input-empty">{busy ? "Uploading…" : "No image yet"}</div>
        )}
        <div className="image-input-actions">
          <label className={`btn btn-small ${value ? "btn-ghost" : "btn-primary"}`}>
            {busy ? "Uploading…" : value ? "Change image" : "Choose image"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={choose}
              disabled={busy}
              className="visually-hidden"
            />
          </label>
          {value && onRemove && (
            <button type="button" className="btn btn-ghost btn-small" onClick={onRemove} disabled={busy}>
              Remove
            </button>
          )}
        </div>
      </div>
      {details && <div className="image-info">{details}</div>}
      <small className="hint">
        JPG, PNG or WebP, up to {MAX_FILE_MB} MB.
        {recommended && ` Best size: ${recommended}.`}{" "}
        {square
          ? `The middle of the picture is cut to a ${square} × ${square} px square.`
          : "Large photos are resized to 1600 px automatically."}
      </small>
      {hint && <small className="hint">{hint}</small>}
      {error && (
        <small className="field-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
