import { initials } from "../utils";

export default function ClubCard({ club, children }) {
  return (
    <article className="club">
      <div className="club-head">
        <span className="club-avatar" aria-hidden="true">
          {initials(club.name)}
        </span>
        <div>
          <h3>{club.name}</h3>
          <p className="club-by">Run by {club.adminName}</p>
        </div>
      </div>
      <p className="club-desc">{club.description || "No description yet."}</p>
      <div className="club-foot">
        <span className="club-members">
          {club.memberCount} {club.memberCount === 1 ? "member" : "members"}
        </span>
        {children && <div className="club-actions">{children}</div>}
      </div>
    </article>
  );
}
