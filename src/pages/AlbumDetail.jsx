import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { formatDate, photoCount } from "../utils";
import AlbumReactions from "../components/AlbumReactions";
import Avatar from "../components/Avatar";
import Gallery from "../components/Gallery";
import Icon from "../components/Icon";
import Notice from "../components/Notice";
import ShareButton from "../components/ShareButton";

export default function AlbumDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const loader = useCallback(async () => {
    const album = await api.get(`/albums/${id}`);
    const club = await api.get(`/clubs/${album.clubId}`).catch(() => null);
    return { album, club };
  }, [id]);
  const { data, error } = useLoad(loader);

  if (!data) {
    return (
      <>
        <Link to="/clubs" className="back-link">
          ← All clubs
        </Link>
        <Notice>{error}</Notice>
        {!error && <p className="empty">Loading album…</p>}
      </>
    );
  }

  const { album, club } = data;
  const canEdit =
    user && (user.role === "SUPER_ADMIN" || (club?.adminIds ?? []).includes(user.id));

  return (
    <>
      <Link to={`/clubs/${album.clubId}`} className="back-link">
        ← {album.clubName || "Club"}
      </Link>

      <header className="album-head">
        <div className="album-head-text">
          <Link to={`/clubs/${album.clubId}`} className="album-by">
            <Avatar name={album.clubName} imageId={album.clubLogoId} className="club-avatar club-avatar-sm" />
            {album.clubName}
          </Link>
          <h1>{album.title}</h1>
          <p className="album-meta">
            <span>
              <Icon name="images" size={16} /> {photoCount(album.photoCount)}
            </span>
            <span>
              <Icon name="calendar" size={16} /> {formatDate(album.createdAt)}
            </span>
            {album.event && (
              <Link to={`/events/${album.event.id}`} className="album-event-link">
                <Icon name="spark" size={16} /> At {album.event.title}
                {album.event.clubName && album.event.clubName !== album.clubName && ` · ${album.event.clubName}`}
              </Link>
            )}
          </p>
          {album.description && <p className="detail-desc">{album.description}</p>}
        </div>
        <div className="album-head-actions">
          {canEdit && (
            <Link to={`/manage?club=${album.clubId}&tab=albums&album=${album.id}`} className="btn btn-ghost">
              Edit album
            </Link>
          )}
          <ShareButton title={album.title} text={`${album.title} · photos by ${album.clubName}`} path={`/albums/${album.id}`} />
        </div>
      </header>

      <Gallery photos={album.photos} showEvent={false} />

      <AlbumReactions album={album} />
    </>
  );
}
