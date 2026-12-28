import { Link } from "react-router-dom";
import { api } from "../../api";
import { useLoad } from "../../useLoad";
import { isPast } from "../../utils";
import Icon from "../../components/Icon";
import Notice from "../../components/Notice";
import PhotoBanner from "../../components/PhotoBanner";
import TicketCard from "../../components/TicketCard";

const loadTickets = () => api.get("/tickets/mine");

/** Tickets grouped by event: upcoming events first (soonest first), then past ones. */
function groupByEvent(tickets) {
  const groups = new Map();
  for (const t of tickets) {
    const list = groups.get(t.eventId) ?? [];
    list.push(t);
    groups.set(t.eventId, list);
  }
  const all = [...groups.values()].map((list) => ({ event: list[0].event, tickets: list.reverse() }));
  const when = (g) => new Date(g.event.eventDate).getTime();
  const upcoming = all.filter((g) => !isPast(g.event.endDate ?? g.event.eventDate)).sort((a, b) => when(a) - when(b));
  const past = all.filter((g) => isPast(g.event.endDate ?? g.event.eventDate)).sort((a, b) => when(b) - when(a));
  return { upcoming, past };
}

export default function MyTickets() {
  const { data: tickets, error } = useLoad(loadTickets);
  const groups = tickets ? groupByEvent(tickets) : null;

  return (
    <>
      <PhotoBanner image="/images/banner-events.webp">
        <span className="kicker kicker-light">
          <Icon name="ticket" size={14} /> Tickets
        </span>
        <h1>My tickets</h1>
        <p className="lead">Show the QR code at the door. Each ticket can be scanned once.</p>
      </PhotoBanner>
      <Notice>{error}</Notice>
      {tickets === null && !error && <p className="empty">Loading your tickets…</p>}
      {tickets?.length === 0 && (
        <section className="panel empty-state">
          <h2 className="panel-title">No tickets yet</h2>
          <p className="muted">Events that sell tickets show a "Buy tickets" box on their page.</p>
          <Link to="/events" className="btn btn-primary">
            Browse workshops &amp; events
          </Link>
        </section>
      )}
      {groups?.upcoming.map((g) => (
        <section key={g.event.id} className="section ticket-group">
          <div className="ticket-list">
            {g.tickets.map((t, i) => (
              <TicketCard key={t.id} ticket={t} index={i} count={g.tickets.length} />
            ))}
          </div>
        </section>
      ))}
      {groups?.past.length > 0 && (
        <section className="section">
          <h2 className="section-title">Past events</h2>
          <div className="ticket-list past">
            {groups.past.flatMap((g) => g.tickets.map((t, i) => <TicketCard key={t.id} ticket={t} index={i} count={g.tickets.length} />))}
          </div>
        </section>
      )}
    </>
  );
}
