import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { api, imageUrl } from "../../api";
import { MAX_FILE_MB, uploadImage } from "../../images";
import { useLoad } from "../../useLoad";
import { formatDate, isPast, photoCount } from "../../utils";
import AlbumCard from "../../components/AlbumCard";
import Notice from "../../components/Notice";

const loadEvents = () => api.get("/events");

/** Uploads the chosen files one by one, reporting progress; returns the photos uploaded. */
async function uploadAll(files, onProgress) {
  const photos = [];
  for (const file of files) {
    onProgress({ done: photos.length, total: files.length });
    photos.push({ imageId: await uploadImage(file), caption: "" });
  }
  return photos;
}

/** Any event on CampusHub can be mentioned, so photo clubs can cover other clubs' events. */
function EventSelect({ value, onChange }) {
  const { data: events } = useLoad(loadEvents);
  const past = (events ?? []).filter((e) => isPast(e.eventDate) && !e.cancelled).reverse();
  const upcoming = (events ?? []).filter((e) => !isPast(e.eventDate) && !e.cancelled);
  const option = (ev) => (
    <option key={ev.id} value={ev.id}>
      {ev.title} · {ev.clubName} · {formatDate(ev.eventDate)}
    </option>
  );
  return (
    <label className="field">
      <span>Taken at an event? (optional)</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not linked to an event</option>
        {past.length > 0 && <optgroup label="Past events">{past.map(option)}</optgroup>}
        {upcoming.length > 0 && <optgroup label="Upcoming events">{upcoming.map(option)}</optgroup>}
      </select>
    </label>
  );
}

const FilePicker = ({ label, busy, progress, onFiles, ghost = false }) => (
  <label className={`btn ${ghost ? "btn-ghost" : "btn-primary"}${busy ? " is-busy" : ""}`}>
    {busy && progress ? `Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : label}
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      multiple
      disabled={busy}
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        if (files.length) onFiles(files);
      }}
      className="visually-hidden"
    />
  </label>
);

/** Photo & media clubs post albums here: new albums, and editing the ones already posted. */
// Super admins (oversee) can look and remove photos or albums; the club's own admins post them.
export default function AlbumsManager({ club, notify, openId, onOpen, oversee = false }) {
  const loader = useCallback(() => api.get(`/albums?clubId=${club.id}&limit=100`), [club.id]);
  const { data: albums, error, reload } = useLoad(loader);

  if (openId) {
    return (
      <AlbumEditor
        key={openId}
        id={openId}
        notify={notify}
        oversee={oversee}
        onBack={() => {
          onOpen(null);
          reload();
        }}
      />
    );
  }

  return (
    <>
      {!oversee && (
        <NewAlbum
          club={club}
          onCreated={(album) => {
            notify(`"${album.title}" posted with ${photoCount(album.photoCount)}. Members were told.`);
            reload();
          }}
        />
      )}
      <Notice>{error}</Notice>
      <h2 className="section-title">
        Albums {albums && <span className="muted">({albums.length})</span>}
      </h2>
      {albums === null && !error && <p className="empty">Loading albums…</p>}
      {albums?.length === 0 && <p className="empty">No albums yet. Post the first one above.</p>}
      <div className="album-grid">
        {albums?.map((album) => (
          <div key={album.id} className="album-manage">
            <AlbumCard album={album} />
            <button type="button" className="btn btn-ghost btn-small" onClick={() => onOpen(album.id)}>
              Edit album
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function NewAlbum({ club, onCreated }) {
  const [values, setValues] = useState({ title: "", description: "", eventId: "" });
  const [photos, setPhotos] = useState([]);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });

  const add = async (files) => {
    setError("");
    setBusy(true);
    try {
      const uploaded = await uploadAll(files, setProgress);
      setPhotos((list) => [...list, ...uploaded].slice(0, 50));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (photos.length === 0) {
      setError("Add at least one photo.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const album = await api.post("/albums", { clubId: club.id, ...values, photos });
      setValues({ title: "", description: "", eventId: "" });
      setPhotos([]);
      onCreated(album);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2 className="panel-title">Post a new album</h2>
      <p className="muted">Pick the photos, give the album a title, and mention the event if they were taken at one.</p>
      <form onSubmit={submit}>
        <div className="field-row two">
          <label className="field">
            <span>Album title</span>
            <input required maxLength={100} value={values.title} onChange={set("title")} placeholder="Freshers' Night 2026" />
          </label>
          <EventSelect value={values.eventId} onChange={(eventId) => setValues({ ...values, eventId })} />
        </div>
        <label className="field">
          <span>About the album (optional)</span>
          <textarea rows={3} maxLength={1000} value={values.description} onChange={set("description")} />
        </label>

        <PhotoCaptions photos={photos} onChange={setPhotos} />
        <div className="form-actions">
          <FilePicker
            label={photos.length ? "Add more photos" : "Choose photos"}
            ghost={photos.length > 0}
            busy={busy}
            progress={progress}
            onFiles={add}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || photos.length === 0}>
            {busy && !progress ? "Posting…" : `Post album${photos.length ? ` (${photoCount(photos.length)})` : ""}`}
          </button>
        </div>
        <small className="hint block">
          Up to 50 photos at a time; add more later. JPG, PNG or WebP, up to {MAX_FILE_MB} MB each. Large photos are resized to
          1600 px automatically.
        </small>
        <Notice>{error}</Notice>
      </form>
    </section>
  );
}

/** Photos picked for a new album, each with an optional caption, before posting. */
function PhotoCaptions({ photos, onChange }) {
  if (photos.length === 0) return null;
  const update = (i, changes) => onChange(photos.map((p, j) => (j === i ? { ...p, ...changes } : p)));
  return (
    <ul className="gallery manage">
      {photos.map((p, i) => (
        <li key={p.imageId} className="gallery-tile">
          <img src={imageUrl(p.imageId)} alt="" loading="lazy" />
          <input
            className="tile-caption"
            maxLength={200}
            placeholder="Caption (optional)"
            aria-label={`Caption for photo ${i + 1}`}
            value={p.caption}
            onChange={(e) => update(i, { caption: e.target.value })}
          />
          <button type="button" className="btn btn-ghost btn-small" onClick={() => onChange(photos.filter((_, j) => j !== i))}>
            Leave out
          </button>
        </li>
      ))}
    </ul>
  );
}

function AlbumEditor({ id, notify, onBack, oversee }) {
  const loader = useCallback(() => api.get(`/albums/${id}`), [id]);
  const { data: album, error: loadError, reload } = useLoad(loader);
  const [values, setValues] = useState(null);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!album) {
    return (
      <>
        <button type="button" className="btn btn-ghost btn-small" onClick={onBack}>
          ← All albums
        </button>
        <Notice>{loadError}</Notice>
        {!loadError && <p className="empty">Loading album…</p>}
      </>
    );
  }

  const form = values ?? { title: album.title, description: album.description, eventId: album.event?.id ?? "" };
  const set = (key) => (e) => setValues({ ...form, [key]: e.target.value });

  const run = async (action, message) => {
    setBusy(true);
    setError("");
    try {
      await action();
      if (message) notify(message);
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const save = (e) => {
    e.preventDefault();
    run(async () => {
      await api.put(`/albums/${id}`, { ...form, eventId: form.eventId || null });
      setValues(null);
    }, "Album saved.");
  };

  const add = (files) =>
    run(async () => {
      for (let i = 0; i < files.length; i += 50) {
        const photos = await uploadAll(files.slice(i, i + 50), ({ done }) => setProgress({ done: i + done, total: files.length }));
        await api.post(`/albums/${id}/photos`, { photos });
      }
    }, `${photoCount(files.length)} added.`);

  const remove = (photo) => {
    if (!window.confirm("Remove this photo from the album?")) return;
    run(() => api.del(`/albums/${id}/photos/${photo.id}`), "Photo removed.");
  };

  const makeCover = (photo) => run(() => api.put(`/albums/${id}`, { ...form, eventId: form.eventId || null, coverPhotoId: photo.id }), "Cover photo changed.");

  const removeAlbum = () => {
    if (!window.confirm(`Delete "${album.title}" and all ${photoCount(album.photoCount)} in it? This cannot be undone.`)) return;
    run(async () => {
      await api.del(`/albums/${id}`);
      onBack();
    }, "Album deleted.");
  };

  return (
    <>
      <div className="manage-bar">
        <button type="button" className="btn btn-ghost btn-small" onClick={onBack}>
          ← All albums
        </button>
        <Link to={`/albums/${id}`} className="btn btn-ghost btn-small">
          View album
        </Link>
      </div>
      <Notice>{error}</Notice>

      {!oversee && (
      <section className="panel">
        <h2 className="panel-title">Album details</h2>
        <form onSubmit={save}>
          <div className="field-row two">
            <label className="field">
              <span>Album title</span>
              <input required maxLength={100} value={form.title} onChange={set("title")} />
            </label>
            <EventSelect value={form.eventId} onChange={(eventId) => setValues({ ...form, eventId })} />
          </div>
          <label className="field">
            <span>About the album (optional)</span>
            <textarea rows={3} maxLength={1000} value={form.description} onChange={set("description")} />
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Save changes
            </button>
          </div>
        </form>
      </section>
      )}

      <div className="section-head">
        <h2 className="section-title">
          Photos <span className="muted">({album.photoCount})</span>
        </h2>
        {!oversee && <FilePicker label="Add photos" busy={busy} progress={progress} onFiles={add} />}
      </div>
      <ul className="gallery manage">
        {album.photos.map((photo) => (
          <li key={photo.id} className="gallery-tile">
            <img src={imageUrl(photo.imageId)} alt={photo.caption || "Album photo"} loading="lazy" />
            <div className="gallery-tile-info">
              <span>{photo.caption || <em className="muted">No caption</em>}</span>
              {photo.id === album.coverPhotoId && <small>Cover photo</small>}
            </div>
            <div className="tile-actions">
              {!oversee && photo.id !== album.coverPhotoId && (
                <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => makeCover(photo)}>
                  Make cover
                </button>
              )}
              {album.photoCount > 1 && (
                <button type="button" className="btn btn-danger btn-small" disabled={busy} onClick={() => remove(photo)}>
                  Remove
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <section className="panel danger-zone">
        <h2 className="panel-title">Delete this album</h2>
        <p className="muted">The album and all its photos are removed for good.</p>
        <button type="button" className="btn btn-danger" disabled={busy} onClick={removeAlbum}>
          Delete album
        </button>
      </section>
    </>
  );
}
