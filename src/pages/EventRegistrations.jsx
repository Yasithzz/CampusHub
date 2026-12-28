import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useLoad } from "../useLoad";
import { formatDate, formatDateTime, formatShort, formatTime, isPast } from "../utils";
import Notice from "../components/Notice";
import PhotoBanner from "../components/PhotoBanner";

// Stops spreadsheet apps from running cell text as a formula (phone numbers like +94 77… are left alone).
const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !/^[+-][\d\s-]*$/.test(text))) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "event";

export default function EventRegistrations() {
  const { id } = useParams();
  const loader = useCallback(() => api.get(`/me/managed/events/${id}/registrations`), [id]);
  const { data, error: loadError, reload } = useLoad(loader);
  const [actionError, setActionError] = useState("");
  const error = actionError || loadError;

  if (!data) {
    return (
      <>
        <Link to="/manage" className="back-link no-print">
          ← Manage clubs
        </Link>
        <Notice>{error}</Notice>
        {!error && <p className="empty">Loading registrations…</p>}
      </>
    );
  }

  const { event, columns, list } = data;
  const closed = !event.registrationOpen;
  const headers = ["#", "Name", "Email", "Student ID", "Registered at", ...columns.map((c) => c.label)];
  const rows = list.map((r, i) => [
    i + 1,
    r.name,
    r.email,
    r.studentId,
    formatDateTime(r.registeredAt),
    ...columns.map((c) => r.answers[c.id] ?? ""),
  ]);

  const downloadCsv = () => {
    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug(event.title)}-registrations.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const closeNow = async () => {
    if (!window.confirm("Close registration now? You can extend it again later from the Manage page.")) return;
    setActionError("");
    try {
      await api.put(`/events/${event.id}/registration`, { closeNow: true });
      reload();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <>
      <Link to={`/manage?club=${event.clubId}`} className="back-link no-print">
        ← Manage {event.clubName}
      </Link>

      <PhotoBanner image={imageUrl(event.imageId) ?? "/images/banner-events.webp"} className="report-head">
        <p className="kicker kicker-light">{event.clubName}</p>
        <h1>{event.title}</h1>
        <p className="lead">
          Registrations · {formatDate(event.eventDate)}, {formatTime(event.eventDate)} · {event.venue}
        </p>
      </PhotoBanner>

      <dl className="stat-row">
        <div>
          <dt>Registered</dt>
          <dd>
            {list.length} <small>of {event.capacity}</small>
          </dd>
        </div>
        <div>
          <dt>Registration</dt>
          <dd>
            {closed ? (
              <span className="badge badge-closed">{event.full ? "Closed: full" : "Closed"}</span>
            ) : (
              <span className="badge badge-open">Open until {formatShort(event.registrationDeadline)}</span>
            )}
          </dd>
        </div>
        <div className="print-only">
          <dt>Exported</dt>
          <dd>{formatDateTime(new Date().toISOString())}</dd>
        </div>
      </dl>

      <Notice>{error}</Notice>

      <div className="toolbar no-print">
        <button type="button" className="btn btn-primary" disabled={!closed || list.length === 0} onClick={downloadCsv}>
          Download Excel (CSV)
        </button>
        <button type="button" className="btn btn-ghost" disabled={!closed || list.length === 0} onClick={() => window.print()}>
          Print / Save as PDF
        </button>
        {!closed && !isPast(event.eventDate) && (
          <button type="button" className="btn btn-ghost" onClick={closeNow}>
            Close registration now
          </button>
        )}
      </div>
      {!closed && (
        <p className="hint no-print">
          The registration document can be downloaded once registration is closed, so the list is final.
        </p>
      )}

      {list.length === 0 ? (
        <p className="empty">Nobody has registered yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={list[i].userId}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell === "" ? <span className="muted">—</span> : cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
