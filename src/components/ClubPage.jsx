import { Link } from "react-router-dom";
import Avatar from "./Avatar";
import EventCard from "./EventCard";
import Icon from "./Icon";

// Shown behind the club's name when the club has no cover picture of its own.
export const DEFAULT_CLUB_HERO = "/images/hero-sunset.webp";

/**
 * The same layout for every club: a full-width hero, upcoming events, then members.
 * Only the data changes from club to club. It draws what it is given and loads nothing,
 * so the page that uses it decides where the data and the buttons come from.
 *
 * club     – { name, description, heroImage (URL or null), logoImageId, memberCount, admins: [{ id, name, avatarId }], contactEmail }
 * events   – the club's upcoming events, as EventCard takes them
 * members  – optional list of members [{ id, name, avatarId, admin }], for people allowed to see it
 * tag      – optional label above the name, such as "Photo & media club"
 * meta     – optional extra line under the description, such as the club's ranking
 * actions  – the buttons in the hero (Join, Manage, …)
 * backTo   – where "All clubs" goes
 * children – any more sections, shown after the members
 */
export default function ClubPage({ club, events = [], members = null, tag, meta, actions, backTo = "/clubs", children }) {
  const admins = club.admins ?? [];
  const count = club.memberCount ?? 0;
  const adminIds = new Set(admins.map((a) => a.id));
  // Members other than the admins, who already have their own row.
  const others = (members ?? []).filter((m) => !adminIds.has(m.id));

  return (
    <div className="club-page">
      <section className="cp-hero">
        <img className="cp-hero-photo" src={club.heroImage || DEFAULT_CLUB_HERO} alt="" fetchPriority="high" />
        <div className="cp-hero-inner">
          <Link to={backTo} className="cp-back">
            ← All clubs
          </Link>
          <div className="cp-hero-text">
            <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar cp-logo" />
            {tag && <span className="cp-tag">{tag}</span>}
            <h1>{club.name}</h1>
            {club.description && <p className="cp-desc">{club.description}</p>}
            <p className="cp-meta">
              <span>
                <Icon name="users" size={15} /> {count} {count === 1 ? "member" : "members"}
              </span>
              <span>
                <Icon name="calendar" size={15} /> {events.length} upcoming {events.length === 1 ? "event" : "events"}
              </span>
              {meta}
            </p>
            {actions && <div className="cp-actions">{actions}</div>}
          </div>
        </div>
      </section>

      <section className="cp-section cp-cream" aria-labelledby="cp-events">
        <div className="cp-inner">
          <div className="home-head">
            <div>
              <span className="home-kicker">What's on</span>
              <h2 id="cp-events">Upcoming events</h2>
            </div>
          </div>
          {events.length === 0 ? (
            <p className="empty">No upcoming events right now. Check back soon.</p>
          ) : (
            <div className="ecard-grid">
              {events.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="cp-section cp-white" aria-labelledby="cp-members">
        <div className="cp-inner">
          <div className="home-head">
            <div>
              <span className="home-kicker">
                {count} {count === 1 ? "member" : "members"}
              </span>
              <h2 id="cp-members">Members</h2>
            </div>
            {club.contactEmail && (
              <a href={`mailto:${club.contactEmail}`} className="pill-link">
                Contact the club <Icon name="arrow" size={16} />
              </a>
            )}
          </div>
          <ul className="cp-people">
            {admins.map((a) => (
              <li key={a.id} className="cp-person">
                <Avatar name={a.name} imageId={a.avatarId} className="user-avatar cp-person-avatar" />
                <strong>{a.name}</strong>
                <span className="etag etag-sand">Club admin</span>
              </li>
            ))}
            {others.map((m) => (
              <li key={m.id} className="cp-person">
                <Avatar name={m.name} imageId={m.avatarId} className="user-avatar cp-person-avatar" />
                <strong>{m.name}</strong>
                <span className="cp-role">Member</span>
              </li>
            ))}
          </ul>
          {admins.length === 0 && others.length === 0 && <p className="empty">No members yet. Be the first to join.</p>}
          {members === null && count > 0 && (
            <p className="cp-note">
              {count} {count === 1 ? "student has" : "students have"} joined. Only the club's admins see the full list.
            </p>
          )}
        </div>
      </section>

      {children}
    </div>
  );
}
