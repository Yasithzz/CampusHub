import { useEffect, useRef, useState } from "react";
import { imageUrl } from "../api";

/** Photo grid; clicking a photo opens it large, with previous / next. */
export default function Gallery({ photos, showEvent = true }) {
  const [index, setIndex] = useState(null);
  const dialog = useRef(null);
  const open = index !== null;
  const photo = open ? photos[index] : null;

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const step = (delta) => setIndex((i) => (i + delta + photos.length) % photos.length);

  return (
    <>
      <ul className="gallery">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="gallery-item" onClick={() => setIndex(i)}>
              <img src={imageUrl(p.imageId)} alt={p.caption || "Club photo"} loading="lazy" />
              {(p.caption || (showEvent && p.eventTitle)) && (
                <span className="gallery-caption">{p.caption || p.eventTitle}</span>
              )}
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        className="lightbox"
        onClose={() => setIndex(null)}
        onClick={(e) => e.target === e.currentTarget && setIndex(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        {photo && (
          <figure>
            <img src={imageUrl(photo.imageId)} alt={photo.caption || "Club photo"} />
            <figcaption>
              <span>
                {photo.caption}
                {showEvent && photo.eventTitle && <em> · {photo.eventTitle}</em>}
              </span>
              <span className="lightbox-count">
                {index + 1} / {photos.length}
              </span>
            </figcaption>
            {photos.length > 1 && (
              <>
                <button type="button" className="lightbox-nav prev" aria-label="Previous photo" onClick={() => step(-1)}>
                  ‹
                </button>
                <button type="button" className="lightbox-nav next" aria-label="Next photo" onClick={() => step(1)}>
                  ›
                </button>
              </>
            )}
            <button type="button" className="lightbox-close" aria-label="Close" onClick={() => setIndex(null)}>
              ×
            </button>
          </figure>
        )}
      </dialog>
    </>
  );
}
