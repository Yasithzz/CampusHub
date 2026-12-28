import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, imageUrl } from "../../api";
import { useAuth } from "../../auth-context";
import { useLoad } from "../../useLoad";
import { formatShort, isPast, lkr, spaced } from "../../utils";
import Notice from "../../components/Notice";
import PhotoBanner from "../../components/PhotoBanner";

/** For club admins: how a ticketed event is selling, who has come in, and who may scan. */
export default function TicketSales() {
  const { id } = useParams();
  const { user } = useAuth();
  const loader = useCallback(async () => {
    const [event, summary] = await Promise.all([api.get(`/events/${id}`), api.get(`/tickets/events/${id}/summary`)]);
    const club = await api.get(`/clubs/${event.clubId}`);
    return { event, summary, club };
  }, [id]);
  const { data, error: loadError, reload } = useLoad(loader);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  if (!data) {
    return (
      <>
        <Notice>{loadError}</Notice>
        {!loadError && <p className="empty">Loading ticket sales…</p>}
      </>
    );
  }
  const { event, summary, club } = data;
  const runsClub = club.adminIds.includes(user.id);
  const words = query.trim().toLowerCase();
  const shown = summary.tickets.filter(
    (t) => !words || [t.holder?.name, t.holder?.email, t.holder?.studentId, t.code, t.typeTitle].some((v) => v?.toLowerCase().includes(words))
  );

  return (
    <>
      <Link to={`/manage?club=${event.clubId}`} className="back-link">
        ← Manage {event.clubName}
      </Link>
      <PhotoBanner image={imageUrl(event.imageId) ?? "/images/banner-events.webp"} row>
        <div className="page-banner-inner">
          <h1>Ticket sales</h1>
          <p className="lead">
            <Link to={`/events/${event.id}`}>{event.title}</Link> · {formatShort(event.eventDate)} · {event.venue}
          </p>
        </div>
        {!event.cancelled && !isPast(event.endDate ?? event.eventDate) && (
          <Link to={`/scan/${event.id}`} className="btn btn-primary">
            Open scanner
          </Link>
        )}
      </PhotoBanner>
      <Notice type="success">{notice}</Notice>
      <Notice>{error}</Notice>

      <div className="sales-tiles">
        <div className="sales-tile">
          <span>Sold</span>
          <strong>{summary.sold}</strong>
          <small>
            {summary.people !== summary.sold ? `tickets for ${summary.people} people · ` : "tickets · "}
            {summary.capacity} places
          </small>
        </div>
        <div className="sales-tile">
          <span>Places free</span>
          <strong>{summary.available}</strong>
          <small>{summary.held > 0 ? `${summary.held} held while people pay` : "on sale now"}</small>
        </div>
        <div className="sales-tile">
          <span>Money taken</span>
          <strong>{lkr(summary.revenue)}</strong>
          <small>paid tickets</small>
        </div>
        <div className="sales-tile">
          <span>Checked in</span>
          <strong>{summary.peopleIn ?? summary.checkedIn}</strong>
          <small>of {summary.people ?? summary.sold} people at the door</small>
        </div>
      </div>

      {summary.types.length > 0 && (
        <section className="section">
          <h2 className="section-title">By ticket type</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th className="num">People each</th>
                  <th className="num">Sold</th>
                  <th className="num">Left</th>
                  <th className="num">Money taken</th>
                  <th className="num">Checked in</th>
                </tr>
              </thead>
              <tbody>
                {summary.types.map((t) => (
                  <tr key={t.title}>
                    <td>{t.title}</td>
                    <td className="num">{t.admits}</td>
                    <td className="num">
                      {t.sold}
                      {t.limit ? <span className="muted"> / {t.limit}</span> : null}
                    </td>
                    <td className="num">{t.left ?? "Until full"}</td>
                    <td className="num">{lkr(t.revenue)}</td>
                    <td className="num">{t.checkedIn}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Scanners
        key={summary.scanners.map((s) => s.id).join()}
        event={event}
        summary={summary}
        canEdit={runsClub}
        onSaved={(text) => {
          setNotice(text);
          setError("");
          reload();
        }}
        onError={setError}
      />

      <section className="section">
        <div className="section-head">
          <h2 className="section-title">
            Tickets <span className="muted">({summary.tickets.length})</span>
          </h2>
          <label className="field search-inline">
            <span className="sr-only">Search tickets</span>
            <input type="search" placeholder="Search name, email, code…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
        {summary.tickets.length === 0 ? (
          <p className="empty">No tickets sold yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Holder</th>
                  <th>Ticket</th>
                  <th>Code</th>
                  <th>Bought</th>
                  <th>At the door</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.holder?.name ?? "Removed account"}</strong>
                      {t.holder && (
                        <small className="block muted">
                          {t.holder.email}
                          {t.holder.studentId && ` · ${t.holder.studentId}`}
                        </small>
                      )}
                    </td>
                    <td>
                      {t.typeTitle}
                      <small className="block muted">
                        {lkr(t.price)}
                        {(t.admits ?? 1) > 1 && ` · ${t.admits} people`}
                      </small>
                    </td>
                    <td>
                      <code>{spaced(t.code)}</code>
                    </td>
                    <td>{formatShort(t.boughtAt)}</td>
                    <td>
                      {t.status === "used" ? (
                        <span className="badge badge-in">In · {formatShort(t.usedAt)}</span>
                      ) : (
                        <span className="muted">Not yet</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/** Club members chosen to scan tickets at the door, besides the club's admins. */
function Scanners({ event, summary, canEdit, onSaved, onError }) {
  const [chosen, setChosen] = useState(() => new Set(summary.scanners.map((s) => s.id)));
  const [busy, setBusy] = useState(false);
  const changed =
    chosen.size !== summary.scanners.length || summary.scanners.some((s) => !chosen.has(s.id));

  const toggle = (memberId) =>
    setChosen((set) => {
      const next = new Set(set);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });

  const save = async () => {
    setBusy(true);
    try {
      await api.put(`/tickets/events/${event.id}/scanners`, { userIds: [...chosen] });
      onSaved("Scanners saved. New scanners were sent a link to the scanner.");
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2 className="panel-title">Who can scan tickets</h2>
      <p className="muted">
        The club's admins can always scan. Choose members to help at the door: they get a notification with a link to the
        scanner.
      </p>
      {summary.members.length === 0 ? (
        <p className="empty">The club has no other members yet.</p>
      ) : (
        <ul className="check-list">
          {summary.members.map((m) => (
            <li key={m.id}>
              <label>
                <input type="checkbox" disabled={!canEdit} checked={chosen.has(m.id)} onChange={() => toggle(m.id)} />
                <span>
                  {m.name} <small className="muted">{m.email}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {canEdit && summary.members.length > 0 && (
        <button type="button" className="btn btn-primary" disabled={!changed || busy} onClick={save}>
          {busy ? "Saving…" : "Save scanners"}
        </button>
      )}
    </section>
  );
}
