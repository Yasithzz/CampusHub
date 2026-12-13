import { useCallback, useState } from "react";
import { api, imageUrl } from "../../api";
import { MAX_FILE_MB, uploadImage } from "../../images";
import { useLoad } from "../../useLoad";
import { isPast } from "../../utils";
import Notice from "../../components/Notice";

export default function GalleryManager({ club, notify }) {
  const loader = useCallback(async () => {
    const [detail, events] = await Promise.all([api.get(`/clubs/${club.id}`), api.get(`/events?clubId=${club.id}`)]);
    return { gallery: detail.gallery, events };
  }, [club.id]);
  const { data, error: loadError, reload } = useLoad(loader);
  const [caption, setCaption] = useState("");
  const [eventId, setEventId] = useState("");
  const [progress, setProgress] = useState(null); // { done, total }
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;

  const events = data?.events ?? [];
  const pastEvents = events.filter((e) => isPast(e.eventDate)).reverse();
  const otherEvents = events.filter((e) => !isPast(e.eventDate));

  const upload = async (e) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length === 0) return;
    setActionError("");
    let done = 0;
    setProgress({ done, total: files.length });
    try {
      for (const file of files) {
        const imageId = await uploadImage(file);
        await api.post(`/clubs/${club.id}/gallery`, { imageId, caption, eventId });
        done += 1;
        setProgress({ done, total: files.length });
      }
      notify(`${done} ${done === 1 ? "photo" : "photos"} added to the gallery.`);
      setCaption("");
    } catch (err) {
      setActionError(done > 0 ? `${done} added, then: ${err.message}` : err.message);
    } finally {
      setProgress(null);
      reload();
    }
  };

  const remove = async (item) => {
    if (!window.confirm("Remove this photo from the gallery?")) return;
    setActionError("");
    try {
      await api.del(`/clubs/${club.id}/gallery/${item.id}`);
      notify("Photo removed.");
      reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <>
      <section className="panel">
        <h2 className="panel-title">Add photos</h2>
        <p className="muted">
          Photos appear in the club's gallery. Link them to an event and they also show on that event's page.
        </p>
        <div className="field-row two">
          <label className="field">
            <span>Event (optional)</span>
            <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
              <option value="">Not linked to an event</option>
              {pastEvents.length > 0 && (
                <optgroup label="Past events">
                  {pastEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherEvents.length > 0 && (
                <optgroup label="Upcoming events">
                  {otherEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <label className="field">
            <span>Caption (optional)</span>
            <input maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </label>
        </div>
        <label className={`btn btn-primary${progress ? " is-busy" : ""}`}>
          {progress ? `Uploading ${progress.done + 1} of ${progress.total}…` : "Choose photos"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={Boolean(progress)}
            onChange={upload}
            className="visually-hidden"
          />
        </label>
        <small className="hint block">You can pick several photos at once. JPG, PNG or WebP, up to {MAX_FILE_MB} MB each. Large photos are resized to 1600 px automatically.</small>
      </section>

      <Notice>{error}</Notice>
      <h2 className="section-title">
        Gallery {data && <span className="muted">({data.gallery.length})</span>}
      </h2>
      {data === null && !error && <p className="empty">Loading photos…</p>}
      {data?.gallery.length === 0 && <p className="empty">No photos yet.</p>}
      <ul className="gallery manage">
        {data?.gallery.map((item) => (
          <li key={item.id} className="gallery-tile">
            <img src={imageUrl(item.imageId)} alt={item.caption || "Club photo"} loading="lazy" />
            <div className="gallery-tile-info">
              <span>{item.caption || <em className="muted">No caption</em>}</span>
              {item.eventTitle && <small>{item.eventTitle}</small>}
            </div>
            <button type="button" className="btn btn-danger btn-small" onClick={() => remove(item)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
