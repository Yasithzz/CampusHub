import { useEffect, useState } from "react";

/** Helps clubs spread the word: the phone's share sheet, WhatsApp, or a copied link. */
export default function ShareButton({ title, text, path }) {
  const [copied, setCopied] = useState(false);
  const url = new URL(path, window.location.origin).href;
  const message = `${text} ${url}`;

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err.name === "AbortError") return; // closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt("Copy this link:", url);
    }
  };

  return (
    <div className="share">
      <button type="button" className="btn btn-ghost btn-small" onClick={share}>
        {copied ? "✓ Link copied" : "Share"}
      </button>
      <a
        className="btn btn-ghost btn-small"
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        WhatsApp
      </a>
      <span className="sr-only" role="status">
        {copied ? "Link copied" : ""}
      </span>
    </div>
  );
}
