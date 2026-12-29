import { Link } from "react-router-dom";
import { imageUrl } from "../api";
import { formatDate, photoCount } from "../utils";
import Icon from "./Icon";

/**
 * The first photos laid out like a post on a social feed: one large, the rest smaller beside or
 * below it, and "+N" on the last one when there are more.
 */
function Collage({ album }) {
  const ids = album.previewImageIds?.length ? album.previewImageIds : album.coverImageId ? [album.coverImageId] : [];
  const more = album.photoCount - ids.length;
  return (
    <span className={`album-collage n-${ids.length}`}>
      {ids.map((id, i) => (
        <span key={id + i} className="album-tile">
          <img src={imageUrl(id)} alt="" loading="lazy" />
          {i === ids.length - 1 && more > 0 && <span className="album-more">+{more}</span>}
        </span>
      ))}
    </span>
  );
}

/** An album as a card: a collage of its photos, title, how many photos, and the event it was taken at. */
export default function AlbumCard({ album, showClub = false }) {
  return (
    <Link to={`/albums/${album.id}`} className="album-card">
      <span className="album-cover">
        <Collage album={album} />
        <span className="album-count">
          <Icon name="images" size={14} /> {photoCount(album.photoCount)}
        </span>
      </span>
      <span className="album-body">
        {showClub && album.clubName && (
          <span className="album-club">
            <Icon name="camera" size={13} /> {album.clubName}
          </span>
        )}
        <strong className="album-title">{album.title}</strong>
        {album.event && <span className="album-event">At {album.event.title}</span>}
        <small className="muted album-stats">
          {formatDate(album.createdAt)}
          {album.likeCount > 0 && (
            <span>
              <Icon name="heart" size={13} /> {album.likeCount}
            </span>
          )}
          {album.commentCount > 0 && (
            <span>
              <Icon name="comment" size={13} /> {album.commentCount}
            </span>
          )}
        </small>
      </span>
    </Link>
  );
}
