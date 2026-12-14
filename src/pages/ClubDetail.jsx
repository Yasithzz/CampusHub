import { useCallback, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { canManageClub, isPast, isPhotoClub, namesList } from "../utils";
import Avatar from "../components/Avatar";
import ShareButton from "../components/ShareButton";
import JoinButton from "../components/JoinButton";
import EventRow from "../components/EventRow";
import AlbumCard from "../components/AlbumCard";
import Icon from "../components/Icon";
import Gallery from "../components/Gallery";
import Notice from "../components/Notice";

export default function ClubDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();

  const loader = useCallback(async () => {
    const [club, events, albums, rankings] = await Promise.all([
      api.get(`/clubs/${id}`),
      api.get(`/events?clubId=${id}`),
      api.get(`/albums?clubId=${id}`),
      api.get("/clubs/rankings?period=month").catch(() => null),
    ]);
    return { club, events, albums, rank: rankings?.list.find((r) => r.club.id === id) ?? null };
  }, [id]);
  const { data, error: loadError, reload } = useLoad(loader);
  const [actionError, setActionError] = useState("");
  const [showAllPast, setShowAllPast] = useState(false);

  if (!data) {
    return (
      <>
        <Link to="/clubs" className="back-link">
          ← All clubs
        </Link>
        <Notice>{loadError}</Notice>
        {!loadError && <p className="empty">Loading club…</p>}
      </>
    );
  }

  const { club, events, albums, rank } = data;
  const photoClub = isPhotoClub(club);
  const upcoming = events.filter((e) => !isPast(e.eventDate));
  const past = events.filter((e) => isPast(e.eventDate)).reverse();
  const pastShown = showAllPast ? past : past.slice(0, 3);
  const isSuper = user?.role === "SUPER_ADMIN";
  const runsIt = Boolean(user) && club.adminIds.includes(user.id);

  return (
    <>
      <Link to="/clubs" className="back-link">
        ← All clubs
      </Link>

      <section className="club-hero">
        <div className="club-hero-cover">
          {club.coverImageId ? <img src={imageUrl(club.coverImageId)} alt="" /> : <div className="hero-fallback" />}
        </div>
        <div className="club-hero-body">
          <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar club-avatar-lg" />
          <div className="club-hero-text">
            {photoClub && (
              <span className="tag tag-photo">
                <Icon name="camera" size={13} /> Photo &amp; media club
              </span>
            )}
            <h1>{club.name}</h1>
            <p className="muted">
              {club.admins.length > 0 && <>Run by {namesList(club.admins)} · </>}
              {club.memberCount} {club.memberCount === 1 ? "member" : "members"}
              {rank && (
                <>
                  {" · "}
                  <Link to="/clubs/rankings" className="rank-link">
                    #{rank.rank} this month · {rank.points} {rank.points === 1 ? "point" : "points"}
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="club-hero-actions">
            {canManageClub(user, club) && (
              <Link to={`/manage?club=${club.id}`} className="btn btn-ghost">
                Manage club
              </Link>
            )}
            {!user ? (
              <Link to="/login" state={{ from: location.pathname }} className="btn btn-primary">
                Log in to join
              </Link>
            ) : isSuper || runsIt ? null : (
              <JoinButton club={club} onChanged={reload} onError={setActionError} />
            )}
          </div>
        </div>
      </section>
      <Notice>{actionError}</Notice>

      <div className="detail-grid">
        <div className="detail-main">
          <section>
            <h2 className="section-title">About</h2>
            <p className="detail-desc">{club.description || "No description yet."}</p>
          </section>

          {(photoClub || albums.length > 0) && (
            <section className="section">
              <h2 className="section-title">
                Albums {albums.length > 0 && <span className="muted">({albums.length})</span>}
              </h2>
              {albums.length === 0 ? (
                <p className="empty">No albums yet. Join the club to hear when the first one is posted.</p>
              ) : (
                <div className="album-grid">
                  {albums.map((album) => (
                    <AlbumCard key={album.id} album={album} />
                  ))}
                </div>
              )}
            </section>
          )}

          {(!photoClub || events.length > 0) && (
          <section className="section">
            <h2 className="section-title">Upcoming events</h2>
            {upcoming.length === 0 && <p className="empty">No upcoming events right now. Check back soon.</p>}
            <div className="agenda">
              {upcoming.map((event) => (
                <EventRow key={event.id} event={event}>
                  <Link to={`/events/${event.id}`} className="btn btn-primary btn-small">
                    {user ? "View & register" : "View details"}
                  </Link>
                </EventRow>
              ))}
            </div>
          </section>
          )}

          {past.length > 0 && (
            <section className="section">
              <h2 className="section-title">Past events</h2>
              <div className="agenda">
                {pastShown.map((event) => (
                  <EventRow key={event.id} event={event} />
                ))}
              </div>
              {past.length > pastShown.length && (
                <button type="button" className="btn btn-ghost btn-small more" onClick={() => setShowAllPast(true)}>
                  Show all {past.length} past events
                </button>
              )}
            </section>
          )}
        </div>

        <aside className="detail-side">
          <div className="card">
            <dl className="facts">
              <div>
                <dt>Contact</dt>
                <dd>
                  {club.contactEmail ? <a href={`mailto:${club.contactEmail}`}>{club.contactEmail}</a> : "Not given"}
                </dd>
              </div>
              <div>
                <dt>{club.admins.length === 1 ? "Club admin" : "Club admins"}</dt>
                <dd>
                  {club.admins.length ? (
                    <ul className="mini-people">
                      {club.admins.map((a) => (
                        <li key={a.id}>
                          <Avatar name={a.name} imageId={a.avatarId} />
                          {a.name}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    "Not chosen yet"
                  )}
                </dd>
              </div>
              <div>
                <dt>Members</dt>
                <dd>{club.memberCount}</dd>
              </div>
              {photoClub ? (
                <div>
                  <dt>Albums</dt>
                  <dd>{albums.length}</dd>
                </div>
              ) : (
                <div>
                  <dt>Upcoming events</dt>
                  <dd>{upcoming.length}</dd>
                </div>
              )}
            </dl>
            <p className="share-label">Invite friends to this club</p>
            <ShareButton
              title={club.name}
              text={`Join ${club.name} on CampusHub!`}
              path={`/clubs/${club.id}`}
            />
          </div>
        </aside>
      </div>

      {(!photoClub || club.gallery.length > 0) && (
        <section className="section">
          <h2 className="section-title">Gallery</h2>
          {club.gallery.length === 0 ? (
            <p className="empty">No photos yet.</p>
          ) : (
            <Gallery photos={club.gallery} />
          )}
        </section>
      )}
    </>
  );
}
