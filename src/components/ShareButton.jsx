import { useEffect, useState } from "react";
import Icon from "./Icon";

/** Copies text, falling back to a hidden text box where the Clipboard API is not allowed. */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.append(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    box.remove();
    return ok;
  }
}

// The phone's share sheet is offered only on touch screens: on a computer it opens the
// system share window instead of copying, which is not what people expect.
const canShareSheet = () =>
  typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;

/** Helps clubs spread the word: copy the link, WhatsApp, or the phone's share sheet. */
export default function ShareButton({ title, text, path }) {
  const [copied, setCopied] = useState(false);
  const url = new URL(path, window.location.origin).href;
  const message = `${text}\n${url}`;

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    if (await copyText(url)) setCopied(true);
    else window.prompt("Copy this link:", url);
  };

  const share = async () => {
    try {
      await navigator.share({ title, text, url });
    } catch (err) {
      if (err.name !== "AbortError") copy();
    }
  };

  return (
    <div className="share">
      <button type="button" className={copied ? "btn btn-primary btn-small" : "btn btn-ghost btn-small"} onClick={copy}>
        <Icon name={copied ? "check" : "link"} size={16} />
        {copied ? "Link copied" : "Copy link"}
      </button>
      <a
        className="btn btn-ghost btn-small"
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        WhatsApp
      </a>
      {canShareSheet() && (
        <button type="button" className="btn btn-ghost btn-small" onClick={share}>
          Share…
        </button>
      )}
      <span className="sr-only" role="status">
        {copied ? "Link copied" : ""}
      </span>
    </div>
  );
}
