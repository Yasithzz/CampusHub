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

/** Choose how many of each ticket, then pay. */
export default function BuyTickets({ event, onError }) {
  const navigate = useNavigate();
  const [counts, setCounts] = useState(() => Object.fromEntries(event.ticketTypes.map((t, i) => [t.id, i === 0 ? 1 : 0])));
  const [phone, setPhone] = useState(() => localStorage.getItem(PHONE_KEY) ?? "");
  const [busy, setBusy] = useState(false);

  const left = Math.max(event.capacity - event.registeredCount, 0);
  const total = event.ticketTypes.reduce((sum, t) => sum + t.price * (counts[t.id] ?? 0), 0);
  const quantity = Object.values(counts).reduce((n, c) => n + c, 0);
  const cap = Math.min(MAX_PER_ORDER, left);
  const change = (id, delta) =>
    setCounts((c) => {
      const next = Math.max(0, (c[id] ?? 0) + delta);
      const others = quantity - (c[id] ?? 0);
      return { ...c, [id]: Math.min(next, cap - others) };
    });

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
        {event.ticketTypes.map((t) => (
          <li key={t.id}>
            <span className="ticket-pick-name">
              <strong>{t.title}</strong>
              <span>{lkr(t.price)}</span>
            </span>
            <span className="stepper" role="group" aria-label={`Number of ${t.title} tickets`}>
              <button type="button" aria-label={`One less ${t.title}`} disabled={!counts[t.id]} onClick={() => change(t.id, -1)}>
                −
              </button>
              <output aria-live="polite">{counts[t.id] ?? 0}</output>
              <button type="button" aria-label={`One more ${t.title}`} disabled={quantity >= cap} onClick={() => change(t.id, 1)}>
                +
              </button>
            </span>
          </li>
        ))}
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
          Total{quantity > 0 && ` · ${quantity} ${quantity === 1 ? "ticket" : "tickets"}`}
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
