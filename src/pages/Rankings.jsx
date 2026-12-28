import { useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { initials } from "../utils";
import Avatar from "../components/Avatar";
import Notice from "../components/Notice";
import PhotoBanner from "../components/PhotoBanner";

const PERIODS = [
  ["month", "This month"],
  ["all", "All time"],
];
const MEDALS = ["🥇", "🥈", "🥉"];

/** Awards for the club that leads one thing, e.g. "Most events". Ties win nothing. */
function awardsFor(list) {
  const awards = new Map();
  const give = (key, label) => {
    const sorted = [...list].sort((a, b) => b[key] - a[key]);
    if (sorted[0] && sorted[0][key] > 0 && sorted[0][key] !== sorted[1]?.[key]) {
      const id = sorted[0].club.id;
      awards.set(id, [...(awards.get(id) ?? []), label]);
    }
  };
  give("events", "Most events");
  give("registrations", "Crowd favourite");
  give("photos", "Best gallery");
  give("members", "Biggest club");
  return awards;
}

export default function Rankings() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const period = params.get("period") === "all" ? "all" : "month";
  const loader = useCallback(() => api.get(`/clubs/rankings?period=${period}`), [period]);
  const { data, error } = useLoad(loader);
  const list = data?.period === period ? data.list : null;
  const awards = list ? awardsFor(list) : new Map();
  const monthName = new Date().toLocaleDateString([], { month: "long", year: "numeric" });
  const isAdmin = user && user.role !== "STUDENT";

  return (
    <>
      <Link to="/clubs" className="back-link">
        ← All clubs
      </Link>
      <PhotoBanner image="/images/banner-clubs.webp" focus="center 62%" row>
        <div className="page-banner-inner">
          <h1>Club rankings</h1>
          <p className="lead">
            Clubs earn points for what they do. The more a club runs and the more students take part, the higher it
            climbs.
          </p>
        </div>
        <div className="chips" role="group" aria-label="Period">
          {PERIODS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={period === key ? "chip active" : "chip"}
              aria-pressed={period === key}
              onClick={() => setParams(key === "month" ? {} : { period: key }, { replace: true })}
            >
              {label}
            </button>
          ))}
        </div>
      </PhotoBanner>

      <Notice>{error}</Notice>
      {!list && !error && <p className="empty">Loading rankings…</p>}
      {list?.length === 0 && <p className="empty">No clubs yet.</p>}

      {list?.length > 0 && (
        <>
          <p className="result-count">{period === "month" ? `Points for ${monthName}` : "Points since the start"}</p>
          <ol className={`podium podium-of-${Math.min(list.length, 3)}`}>
            {list.slice(0, 3).map((row, i) => (
              <li key={row.club.id} className={`podium-${i + 1}`}>
                <Link to={`/clubs/${row.club.id}`} className="podium-card">
                  <span className="podium-cover">
                    {row.club.logoImageId || row.club.coverImageId ? (
                      <img src={imageUrl(row.club.logoImageId || row.club.coverImageId)} alt="" />
                    ) : (
                      <span>{initials(row.club.name)}</span>
                    )}
                  </span>
                  <span className="podium-medal" aria-hidden="true">
                    {MEDALS[row.rank - 1] ?? `#${row.rank}`}
                  </span>
                  <span className="podium-name">{row.club.name}</span>
                  <span className="podium-points">
                    <strong>{row.points}</strong> {row.points === 1 ? "point" : "points"}
                  </span>
                  <span className="sr-only">, place {row.rank}</span>
                </Link>
              </li>
            ))}
          </ol>

          <div className="table-wrap">
            <table className="rank-table">
              <thead>
                <tr>
                  <th>Place</th>
                  <th>Club</th>
                  <th className="num">Events</th>
                  <th className="num">Registrations</th>
                  <th className="num">Photos</th>
                  <th className="num">Members</th>
                  <th className="num">Points</th>
                </tr>
              </thead>
              <tbody>
                {list.map((row) => (
                  <tr key={row.club.id}>
                    <td className="rank-place">{MEDALS[row.rank - 1] ?? row.rank}</td>
                    <td>
                      <Link to={`/clubs/${row.club.id}`} className="rank-club">
                        <Avatar name={row.club.name} imageId={row.club.logoImageId} className="club-avatar club-avatar-sm" />
                        {row.club.name}
                      </Link>
                      {(awards.get(row.club.id) ?? []).map((a) => (
                        <span key={a} className="badge badge-award">
                          {a}
                        </span>
                      ))}
                    </td>
                    <td className="num">{row.events}</td>
                    <td className="num">{row.registrations}</td>
                    <td className="num">{row.photos}</td>
                    <td className="num">{row.members}</td>
                    <td className="num rank-points">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {data && (
        <section className="panel how-points">
          <h2 className="panel-title">How points work</h2>
          <ul className="points-list">
            <li>
              <strong>{data.points.event}</strong> for each event the club holds{period === "month" && " this month"}
            </li>
            <li>
              <strong>{data.points.registration}</strong> for each student who registers
              {period === "month" && " this month"}
            </li>
            <li>
              <strong>{data.points.photo}</strong> for each photo added to the gallery{period === "month" && " this month"}
            </li>
            <li>
              <strong>{data.points.member}</strong> for each club member
            </li>
          </ul>
          <p className="muted">
            {period === "month"
              ? "Every month starts fresh, except members, so any club can reach the top."
              : "All-time points count everything since the club started."}
            {isAdmin &&
              " To climb: run events often, put your best one in the Spotlight, share links with friends, and post photos after each event."}
          </p>
        </section>
      )}
    </>
  );
}
