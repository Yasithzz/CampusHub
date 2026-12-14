import { Link } from "react-router-dom";
import { imageUrl } from "../api";
import { formatDate, photoCount } from "../utils";
import Icon from "./Icon";

/** An album as a card: cover photo, title, how many photos, and the event it was taken at. */
export default function AlbumCard({ album, showClub = false }) {
  return (
    <Link to={`/albums/${album.id}`} className="album-card">
      <span className="album-cover">
        {album.coverImageId ? <img src={imageUrl(album.coverImageId)} alt="" loading="lazy" /> : <span />}
        <span className="album-count">
          <Icon name="images" size={14} /> {photoCount(album.photoCount)}
        </span>
      </span>
      <span className="album-body">
        <strong className="album-title">{album.title}</strong>
        {album.event && <span className="album-event">At {album.event.title}</span>}
        <small className="muted">
          {showClub && album.clubName ? `${album.clubName} · ` : ""}
          {formatDate(album.createdAt)}
        </small>
      </span>
    </Link>
  );
}
