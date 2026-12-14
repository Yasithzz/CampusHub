import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { lkr } from "../utils";

const MAX_PER_ORDER = 10;
const PHONE_KEY = "campushub_phone";

/** Sends the browser to the payment gateway's checkout page with the signed form fields. */
function goToGateway({ url, fields }) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = url;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

const admitsOf = (type) => type.admits ?? 1;

/** The most of one type that fits beside the others chosen: the type's own limit, the venue's free places, the order limit. */
function mostOf(type, counts, types, placesLeft) {
  const others = types.filter((t) => t.id !== type.id);
  const otherTickets = others.reduce((n, t) => n + (counts[t.id] ?? 0), 0);
  const otherPeople = others.reduce((n, t) => n + (counts[t.id] ?? 0) * admitsOf(t), 0);
  return Math.max(
    0,
    Math.min(
      MAX_PER_ORDER - otherTickets,
      Math.floor((placesLeft - otherPeople) / admitsOf(type)),
      type.left ?? Infinity
    )
  );
}

/** Choose how many of each ticket, then pay. */
export default function BuyTickets({ event, onError }) {
  const navigate = useNavigate();
  const placesLeft = Math.max(event.capacity - event.registeredCount, 0);
  const [counts, setCounts] = useState(() => {
    const first = event.ticketTypes.find((t) => mostOf(t, {}, event.ticketTypes, placesLeft) > 0);
    return Object.fromEntries(event.ticketTypes.map((t) => [t.id, t === first ? 1 : 0]));
  });
  const [phone, setPhone] = useState(() => localStorage.getItem(PHONE_KEY) ?? "");
  const [busy, setBusy] = useState(false);

  const total = event.ticketTypes.reduce((sum, t) => sum + t.price * (counts[t.id] ?? 0), 0);
  const quantity = Object.values(counts).reduce((n, c) => n + c, 0);
  const people = event.ticketTypes.reduce((n, t) => n + (counts[t.id] ?? 0) * admitsOf(t), 0);
  const change = (type, delta) =>
    setCounts((c) => ({
      ...c,
      [type.id]: Math.min(Math.max(0, (c[type.id] ?? 0) + delta), mostOf(type, c, event.ticketTypes, placesLeft)),
    }));

  const buy = async (e) => {
    e.preventDefault();
    if (quantity === 0) return onError("Choose at least one ticket.");
    setBusy(true);
    onError("");
    try {
      localStorage.setItem(PHONE_KEY, phone.trim());
      const items = Object.entries(counts).map(([typeId, n]) => ({ typeId, quantity: n }));
      const started = await api.post("/tickets/checkout", { eventId: event.id, items, phone });
      if (started.payment) goToGateway(started.payment);
      else navigate(`/orders/${started.orderId}`);
    } catch (err) {
      onError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={buy} className="buy-tickets">
      <ul className="ticket-pick">
        {event.ticketTypes.map((t) => {
          const soldOut = t.left === 0;
          const most = mostOf(t, counts, event.ticketTypes, placesLeft);
          return (
            <li key={t.id} className={soldOut ? "sold-out" : undefined}>
              <span className="ticket-pick-name">
                <strong>{t.title}</strong>
                <span>{lkr(t.price)}</span>
                <small className="ticket-pick-facts">
                  {admitsOf(t) > 1 ? `Lets in ${admitsOf(t)} people` : "1 person"}
                  {soldOut ? " · Sold out" : t.left !== null && t.left <= 10 ? ` · Only ${t.left} left` : ""}
                </small>
              </span>
              <span className="stepper" role="group" aria-label={`Number of ${t.title} tickets`}>
                <button type="button" aria-label={`One less ${t.title}`} disabled={!counts[t.id]} onClick={() => change(t, -1)}>
                  −
                </button>
                <output aria-live="polite">{counts[t.id] ?? 0}</output>
                <button type="button" aria-label={`One more ${t.title}`} disabled={(counts[t.id] ?? 0) >= most} onClick={() => change(t, 1)}>
                  +
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <label className="field">
        <span>Mobile number</span>
        <input
          type="tel"
          required
          autoComplete="tel"
          inputMode="tel"
          placeholder="07X XXX XXXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <small className="hint">The payment page needs it.</small>
      </label>
      <p className="ticket-total">
        <span>
          Total
          {quantity > 0 &&
            ` · ${quantity} ${quantity === 1 ? "ticket" : "tickets"}${people !== quantity ? `, ${people} people` : ""}`}
        </span>
        <strong>{lkr(total)}</strong>
      </p>
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || quantity === 0}>
        {busy ? "Opening payment…" : `Buy ${quantity === 1 ? "ticket" : "tickets"}`}
      </button>
      <small className="hint block secure-note">Payments are handled securely by PayHere. Tickets are held for you for 30 minutes while you pay.</small>
    </form>
  );
}
