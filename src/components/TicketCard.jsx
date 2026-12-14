import { useEffect, useRef } from "react";
import QRCode from "qrcode";
import { Link } from "react-router-dom";
import { formatDate, formatShort, lkr, qrText, spaced, timeRange } from "../utils";

function Qr({ code, size }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (canvas.current) {
      QRCode.toCanvas(canvas.current, qrText(code), { width: size, margin: 1, errorCorrectionLevel: "M" }).catch(() => {});
    }
  }, [code, size]);
  return <canvas ref={canvas} width={size} height={size} role="img" aria-label={`QR code for ticket ${spaced(code)}`} />;
}

/** A ticket as it is shown at the door: the event, the ticket type and a large QR code. */
export default function TicketCard({ ticket, index, count }) {
  const event = ticket.event;
  const used = ticket.status === "used";
  return (
    <article className={`qr-ticket${used ? " is-used" : ""}${event?.cancelled ? " is-cancelled" : ""}`}>
      <div className="qr-ticket-main">
        <p className="qr-ticket-kicker">
          {event?.clubName} {count > 1 && <span>· Ticket {index + 1} of {count}</span>}
        </p>
        <h3>
          {event ? <Link to={`/events/${event.id}`}>{event.title}</Link> : "Event removed"}
        </h3>
        {event && (
          <dl className="qr-ticket-facts">
            <div>
              <dt>Date</dt>
              <dd>{formatDate(event.eventDate)}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{timeRange(event)}</dd>
            </div>
            <div>
              <dt>Venue</dt>
              <dd>{event.venue}</dd>
            </div>
            <div>
              <dt>Ticket</dt>
              <dd>
                {ticket.typeTitle} · {lkr(ticket.price)}
                {(ticket.admits ?? 1) > 1 && ` · Admits ${ticket.admits}`}
              </dd>
            </div>
          </dl>
        )}
      </div>
      <div className="qr-ticket-stub">
        <Qr code={ticket.code} size={180} />
        <code className="qr-ticket-code">{spaced(ticket.code)}</code>
        {used ? (
          <span className="tag qr-ticket-state">Checked in {ticket.usedAt && formatShort(ticket.usedAt)}</span>
        ) : event?.cancelled ? (
          <span className="tag qr-ticket-state">Event cancelled</span>
        ) : (
          <span className="tag tag-going qr-ticket-state">Valid · show at the door</span>
        )}
      </div>
    </article>
  );
}
