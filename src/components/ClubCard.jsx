import { Link } from "react-router-dom";
import { imageUrl } from "../api";
import { initials, namesList } from "../utils";
import Avatar from "./Avatar";
import Icon from "./Icon";

export default function ClubCard({ club, children }) {
  const link = `/clubs/${club.id}`;
  return (
    <article className="club">
      <Link to={link} className="club-cover" tabIndex={-1} aria-hidden="true">
        {club.coverImageId ? <img src={imageUrl(club.coverImageId)} alt="" loading="lazy" /> : <span>{initials(club.name)}</span>}
        {club.kind === "photos" && (
          <span className="tag tag-photo club-kind-tag">
            <Icon name="camera" size={13} /> Photo &amp; media
          </span>
        )}
        {club.member && (
          <span className="tag tag-going club-tag">
            <Icon name="check" size={13} /> Member
          </span>
        )}
      </Link>
      <div className="club-body">
        <div className="club-head">
          <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar club-avatar-float" />
          <div>
            <h3>
              <Link to={link}>{club.name}</Link>
            </h3>
            {club.admins?.length > 0 && <p className="club-by">Run by {namesList(club.admins)}</p>}
          </div>
        </div>
        <p className="club-desc">{club.description || "No description yet."}</p>
        <div className="club-foot">
          <span className="club-members">
            <Icon name="users" size={16} />
            {club.memberCount} {club.memberCount === 1 ? "member" : "members"}
          </span>
          {children && <div className="club-actions">{children}</div>}
        </div>
      </div>
    </article>
  );
}
