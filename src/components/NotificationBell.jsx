import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";

const CHECK_EVERY_MS = 60 * 1000;

const ICONS = {
  new_event: "✦",
  registration_extended: "⏳",
  event_changed: "↻",
  event_cancelled: "✕",
  event_postponed: "⇢",
  registered: "✓",
  reminder: "⏰",
  event_live: "◉",
  live_request: "◉",
  event_full: "●",
  club_created: "+",
  club_admin: "★",
  club_closed: "✕",
  member_removed: "−",
  join_request: "?",
  new_album: "▣",
  ticket_purchased: "🎟",
  scanner_added: "⌗",
  join_approved: "✓",
  join_declined: "✕",
  role_changed: "★",
  security: "!",
};

/** "just now", "5 min ago", "3 h ago", or a date. */
function timeAgo(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

/** The bell in the top bar: unread count, the list of notifications, and a pop-up alert for new ones. */
export default function NotificationBell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const seen = useRef(null); // ids already known, so only new ones pop up
  const wrap = useRef(null);

  const load = useCallback(async () => {
    try {
      const next = await api.get("/me/notifications");
      if (seen.current) {
        const fresh = next.list.filter((n) => !n.read && !seen.current.has(n.id));
        if (fresh.length > 0) setToast({ ...fresh[0], more: fresh.length - 1 });
      }
      seen.current = new Set(next.list.map((n) => n.id));
      setData(next);
    } catch {
      // Try again at the next check.
    }
  }, []);

  // Check now, on every page change, when the tab comes back into view, and every minute.
  useEffect(() => {
    load();
  }, [load, pathname]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, CHECK_EVERY_MS);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  // The pop-up alert goes away by itself.
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Close the list on a click outside it or on Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrap.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markRead = async (ids) => {
    setData((d) => d && {
      unread: ids ? Math.max(d.unread - d.list.filter((n) => !n.read && ids.includes(n.id)).length, 0) : 0,
      list: d.list.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)),
    });
    await api.post("/me/notifications/read", ids ? { ids } : {}).catch(() => load());
  };

  const openNotification = (n) => {
    setOpen(false);
    setToast(null);
    if (!n.read) markRead([n.id]);
    if (n.link) navigate(n.link);
  };

  const clearAll = async () => {
    setData({ unread: 0, list: [] });
    await api.del("/me/notifications").catch(() => load());
  };

  const unread = data?.unread ?? 0;

  return (
    <div className="bell-wrap" ref={wrap}>
      <button
        type="button"
        className={open ? "bell open" : "bell"}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
      >
        <BellIcon />
        {unread > 0 && <span className="bell-count">{unread > 99 ? "99+" : unread}</span>}
      </button>

      {/* Drawn on the page body: the top bar's blur would otherwise pin it inside the bar. */}
      {toast &&
        createPortal(
          <div className="toast" role="status">
            <button type="button" className="toast-main" onClick={() => openNotification(toast)}>
              <span className={`note-icon note-${toast.type}`} aria-hidden="true">
                {ICONS[toast.type] ?? "•"}
              </span>
              <span className="note-text">
                <span className="note-title">{toast.title}</span>
                {toast.body && <span className="note-body">{toast.body}</span>}
                {toast.more > 0 && <span className="note-time">and {toast.more} more</span>}
              </span>
            </button>
            <button type="button" className="toast-close" aria-label="Close alert" onClick={() => setToast(null)}>
              ×
            </button>
          </div>,
          document.body
        )}

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button type="button" className="link-btn" onClick={() => markRead(null)}>
                Mark all as read
              </button>
            )}
          </div>
          {!data ? (
            <p className="bell-empty">Loading…</p>
          ) : data.list.length === 0 ? (
            <p className="bell-empty">You're all caught up. New events, changes and reminders will show up here.</p>
          ) : (
            <>
              <ul className="bell-list">
                {data.list.map((n) => (
                  <li key={n.id}>
                    <button type="button" className={n.read ? "note" : "note unread"} onClick={() => openNotification(n)}>
                      <span className={`note-icon note-${n.type}`} aria-hidden="true">
                        {ICONS[n.type] ?? "•"}
                      </span>
                      <span className="note-text">
                        <span className="note-title">{n.title}</span>
                        {n.body && <span className="note-body">{n.body}</span>}
                        <span className="note-time">{timeAgo(n.createdAt)}</span>
                      </span>
                      {!n.read && <span className="sr-only">(unread)</span>}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="bell-foot">
                <button type="button" className="link-btn" onClick={clearAll}>
                  Clear all
                </button>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setOpen(false);
                    navigate("/settings");
                  }}
                >
                  Notification settings
                </button>
              </div>
            </>
          )}
        </div>
      )}

    </div>
  );
}
