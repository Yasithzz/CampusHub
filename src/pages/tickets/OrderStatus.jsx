import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../api";
import { useLoad } from "../../useLoad";
import { formatShort, lkr } from "../../utils";
import Notice from "../../components/Notice";
import TicketCard from "../../components/TicketCard";

const CHECK_EVERY_MS = 3000;
const GIVE_UP_AFTER = 40; // about two minutes

/** Where PayHere sends the buyer back: waits for the payment to be confirmed, then shows the tickets. */
export default function OrderStatus() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const leftPayment = params.get("cancelled") === "1";
  const loader = useCallback(() => api.get(`/tickets/orders/${id}`), [id]);
  const { data: order, error: loadError, reload } = useLoad(loader);
  const [checks, setChecks] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const waiting = order?.status === "pending" && !leftPayment && !order.demo;
  useEffect(() => {
    if (!waiting || checks >= GIVE_UP_AFTER) return undefined;
    const timer = setTimeout(() => {
      setChecks((n) => n + 1);
      reload();
    }, CHECK_EVERY_MS);
    return () => clearTimeout(timer);
  }, [waiting, checks, reload]);

  const run = async (path) => {
    setBusy(true);
    setError("");
    try {
      await api.post(path);
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!order) {
    return (
      <>
        <Notice>{loadError}</Notice>
        {!loadError && <p className="empty">Loading your order…</p>}
      </>
    );
  }

  const event = order.event;
  const summary = (
    <ul className="order-lines">
      {order.items.map((i) => (
        <li key={i.typeId}>
          <span>
            {i.quantity} × {i.title}
          </span>
          <span>{lkr(i.price * i.quantity)}</span>
        </li>
      ))}
      <li className="order-total">
        <span>Total</span>
        <strong>{lkr(order.amount)}</strong>
      </li>
    </ul>
  );

  return (
    <>
      {event && (
        <Link to={`/events/${event.id}`} className="back-link">
          ← {event.title}
        </Link>
      )}
      <Notice>{error}</Notice>

      {order.status === "paid" && (
        <>
          <header className="page-head order-head paid">
            <span className="order-icon" aria-hidden="true">✓</span>
            <div>
              <h1>You're going!</h1>
              <p className="lead">
                Payment of {lkr(order.amount)} received. Here {order.tickets.length === 1 ? "is your ticket" : `are your ${order.tickets.length} tickets`}:
                show the QR code at the door. They're also in <Link to="/tickets">My tickets</Link>.
              </p>
            </div>
          </header>
          <div className="ticket-list">
            {order.tickets.map((t, i) => (
              <TicketCard key={t.id} ticket={t} index={i} count={order.tickets.length} />
            ))}
          </div>
        </>
      )}

      {order.status === "pending" && (
        <section className="panel order-panel">
          {order.demo ? (
            <>
              <h1 className="panel-title">Test payment</h1>
              <p className="muted">
                No payment gateway is set up on this server, so you can pay with a test button instead. No money is taken.
              </p>
              {summary}
              <div className="form-actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(`/tickets/orders/${id}/demo-pay`)}>
                  Pay {lkr(order.amount)} (test)
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(`/tickets/orders/${id}/cancel`)}>
                  Cancel
                </button>
              </div>
            </>
          ) : leftPayment ? (
            <>
              <h1 className="panel-title">Payment not finished</h1>
              <p className="muted">
                You left the payment page. Your tickets are held until {formatShort(order.expiresAt)}; after that they go back on sale.
              </p>
              {summary}
              <div className="form-actions">
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(`/tickets/orders/${id}/cancel`)}>
                  Cancel this order
                </button>
                {event && (
                  <Link to={`/events/${event.id}`} className="btn btn-primary">
                    Back to the event
                  </Link>
                )}
              </div>
            </>
          ) : (
            <>
              <h1 className="panel-title">
                <span className="spinner" aria-hidden="true" /> Confirming your payment…
              </h1>
              <p className="muted">
                {checks >= GIVE_UP_AFTER
                  ? "This is taking longer than usual. If you paid, your tickets will appear in My tickets as soon as PayHere confirms it, and you'll get a notification."
                  : "PayHere is letting us know. This usually takes a few seconds."}
              </p>
              {summary}
              {checks >= GIVE_UP_AFTER && (
                <Link to="/tickets" className="btn btn-ghost">
                  Go to My tickets
                </Link>
              )}
            </>
          )}
        </section>
      )}

      {["cancelled", "failed", "expired"].includes(order.status) && (
        <section className="panel order-panel">
          <h1 className="panel-title">
            {order.status === "failed" ? "The payment didn't go through" : order.status === "expired" ? "This order timed out" : "Order cancelled"}
          </h1>
          <p className="muted">
            {order.status === "failed"
              ? "No tickets were issued. You can try again from the event page."
              : "No money was taken and the tickets went back on sale. You can start again from the event page."}
          </p>
          {summary}
          {event && (
            <Link to={`/events/${event.id}`} className="btn btn-primary">
              Back to {event.title}
            </Link>
          )}
        </section>
      )}
    </>
  );
}
