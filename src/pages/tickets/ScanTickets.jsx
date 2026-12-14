import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import jsQR from "jsqr";
import { api } from "../../api";
import { useLoad } from "../../useLoad";
import { formatShort, formatTime } from "../../utils";
import Icon from "../../components/Icon";
import Notice from "../../components/Notice";

const SAME_CODE_PAUSE_MS = 4000; // a QR held in front of the camera is read only once
const SCAN_WIDTH = 480; // frames are shrunk to this width before decoding, to keep it fast

const RESULTS = {
  valid: { tone: "ok", title: "Valid ticket", text: "Let them in." },
  used: { tone: "bad", title: "Already used", text: "This ticket was already scanned." },
  not_found: { tone: "bad", title: "Not a ticket", text: "No ticket has this code. It may be fake or mistyped." },
  wrong_event: { tone: "warn", title: "Wrong event", text: "This ticket is for a different event." },
  cancelled: { tone: "warn", title: "Event cancelled", text: "This event was cancelled." },
};

/** Reads the camera frame by frame and calls onCode for each QR code that comes into view. */
function scanFrames({ video, canvas, frame, last, onCode }) {
  const step = () => {
    const v = video.current;
    const c = canvas.current;
    if (v && c && v.readyState >= 2 && v.videoWidth) {
      const scale = Math.min(1, SCAN_WIDTH / v.videoWidth);
      c.width = Math.round(v.videoWidth * scale);
      c.height = Math.round(v.videoHeight * scale);
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const found = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" });
      const now = Date.now();
      if (found?.data && !(found.data === last.current.code && now - last.current.at < SAME_CODE_PAUSE_MS)) {
        last.current = { code: found.data, at: now };
        onCode(found.data);
      } else if (found?.data) {
        last.current.at = now;
      }
    }
    frame.current = requestAnimationFrame(step);
  };
  frame.current = requestAnimationFrame(step);
}

/** Ticket check-in at the door: scan QR codes with the camera, or type a ticket code. */
export default function ScanTickets() {
  const { id } = useParams();
  const loader = useCallback(() => api.get(`/events/${id}`), [id]);
  const { data: event, error: loadError } = useLoad(loader);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const [counts, setCounts] = useState(null);

  const video = useRef(null);
  const canvas = useRef(null);
  const stream = useRef(null);
  const frame = useRef(0);
  const busy = useRef(false);
  const last = useRef({ code: "", at: 0 });

  const check = useCallback(
    async (code) => {
      if (busy.current) return;
      busy.current = true;
      setError("");
      try {
        const res = await api.post("/tickets/check", { eventId: id, code });
        setResult({ ...res, at: Date.now() });
        setCounts({ checkedIn: res.checkedIn, sold: res.sold });
        navigator.vibrate?.(res.result === "valid" ? 120 : [80, 60, 80]);
      } catch (err) {
        setError(err.message);
      } finally {
        busy.current = false;
      }
    },
    [id]
  );

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCameraOn(false);
  }, []);

  const start = async () => {
    setCameraError("");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      video.current.srcObject = stream.current;
      await video.current.play();
      setCameraOn(true);
      scanFrames({ video, canvas, frame, last, onCode: check });
    } catch (err) {
      stop();
      setCameraError(
        err?.name === "NotAllowedError"
          ? "Camera permission was refused. Allow the camera for this site in your browser settings, or type the ticket code below."
          : "Could not open the camera. Type the ticket code below instead."
      );
    }
  };

  // Turn the camera off when leaving the page.
  useEffect(() => stop, [stop]);

  const submitManual = (e) => {
    e.preventDefault();
    if (manual.trim()) check(manual.trim());
    setManual("");
  };

  if (!event) {
    return (
      <>
        <Notice>{loadError}</Notice>
        {!loadError && <p className="empty">Loading…</p>}
      </>
    );
  }

  const shown = result ? RESULTS[result.result] : null;

  return (
    <div className="scan-page">
      <Link to={`/events/${event.id}`} className="back-link">
        ← {event.title}
      </Link>
      <header className="scan-head">
        <div>
          <h1>Scan tickets</h1>
          <p className="muted">
            {event.title} · {formatShort(event.eventDate)} · {event.venue}
          </p>
        </div>
        {counts && (
          <p className="scan-count" aria-live="polite">
            <strong>{counts.checkedIn}</strong> of {counts.sold} checked in
          </p>
        )}
      </header>

      <div className={`scan-camera${cameraOn ? " on" : ""}`}>
        <video ref={video} playsInline muted />
        <canvas ref={canvas} hidden />
        {cameraOn ? (
          <>
            <span className="scan-frame" aria-hidden="true" />
            <button type="button" className="btn btn-glass btn-small scan-stop" onClick={stop}>
              Stop camera
            </button>
          </>
        ) : (
          <div className="scan-start">
            <Icon name="camera" size={36} />
            <button type="button" className="btn btn-primary" onClick={start}>
              Start camera
            </button>
            <small>Point it at the QR code on the ticket.</small>
          </div>
        )}
      </div>
      <Notice>{cameraError}</Notice>
      <Notice>{error}</Notice>

      {shown && (
        <section key={result.at} className={`scan-result ${shown.tone}`} role="status" aria-live="assertive">
          <span className="scan-result-icon" aria-hidden="true">
            {shown.tone === "ok" ? "✓" : shown.tone === "warn" ? "!" : "✕"}
          </span>
          <div>
            <h2>{shown.title}</h2>
            {result.ticket && (
              <p className="scan-holder">
                <strong>{result.ticket.name}</strong>
                {result.ticket.studentId && <span> · {result.ticket.studentId}</span>}
                <span className="tag">{result.ticket.typeTitle}</span>
              </p>
            )}
            {result.result === "valid" && (result.ticket?.admits ?? 1) > 1 && (
              <p className="scan-admits">Let in {result.ticket.admits} people on this ticket</p>
            )}
            <p>
              {result.result === "used" && result.usedAt
                ? `Checked in at ${formatTime(result.usedAt)}${result.usedBy ? ` by ${result.usedBy}` : ""}.`
                : result.result === "wrong_event"
                  ? `It is for ${result.otherEvent}.`
                  : shown.text}
            </p>
          </div>
        </section>
      )}

      <form className="scan-manual" onSubmit={submitManual}>
        <label className="field">
          <span>Or type the ticket code</span>
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="ABCDE-FGHJK-…"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <button type="submit" className="btn btn-ghost">
          Check
        </button>
      </form>
    </div>
  );
}
