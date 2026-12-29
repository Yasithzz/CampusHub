import { useCallback, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useAuth } from "../auth-context";
import { useLoad } from "../useLoad";
import { canManageClub, isPast, isPhotoClub } from "../utils";
import ClubPage from "../components/ClubPage";
import ShareButton from "../components/ShareButton";
import JoinButton from "../components/JoinButton";
import EventRow from "../components/EventRow";
import AlbumCard from "../components/AlbumCard";
import Icon from "../components/Icon";
import Gallery from "../components/Gallery";
import Notice from "../components/Notice";

/** Loads a club and draws it with the shared ClubPage layout. */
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
    // The full member list is only for the club's admins and super admins.
    const members = canManageClub(user, club) ? await api.get(`/clubs/${id}/members`).catch(() => null) : null;
    return { club, events, albums, members, rank: rankings?.list.find((r) => r.club.id === id) ?? null };
  }, [id, user]);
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

  const { club, events, albums, members, rank } = data;
  const photoClub = isPhotoClub(club);
  const upcoming = events.filter((e) => !isPast(e.eventDate));
  const past = events.filter((e) => isPast(e.eventDate)).reverse();
  const pastShown = showAllPast ? past : past.slice(0, 3);
  const isSuper = user?.role === "SUPER_ADMIN";
  const runsIt = Boolean(user) && club.adminIds.includes(user.id);

  const actions = (
    <>
      {!user ? (
        <Link to="/login" state={{ from: location.pathname }} className="btn btn-primary">
          Log in to join
        </Link>
      ) : isSuper || runsIt ? null : (
        <JoinButton club={club} onChanged={reload} onError={setActionError} />
      )}
      {canManageClub(user, club) && (
        <Link to={`/manage?club=${club.id}`} className="btn btn-ghost">
          Manage club
        </Link>
      )}
      <ShareButton title={club.name} text={`Join ${club.name} on CampusHub!`} path={`/clubs/${club.id}`} />
    </>
  );

  return (
    <ClubPage
      club={{ ...club, heroImage: imageUrl(club.coverImageId) }}
      events={upcoming}
      members={members}
      tag={
        photoClub ? (
          <>
            <Icon name="camera" size={13} /> Photo &amp; media club
          </>
        ) : null
      }
      meta={
        rank && (
          <Link to="/clubs/rankings" className="cp-rank">
            <Icon name="trophy" size={15} /> #{rank.rank} this month · {rank.points} {rank.points === 1 ? "point" : "points"}
          </Link>
        )
      }
      actions={actions}
    >
      {actionError && (
        <div className="cp-inner cp-notice">
          <Notice>{actionError}</Notice>
        </div>
      )}

      {(photoClub || albums.length > 0) && (
        <section className="cp-section cp-cream" aria-labelledby="cp-albums">
          <div className="cp-inner">
            <div className="home-head">
              <div>
                <span className="home-kicker">Photo albums &amp; media</span>
                <h2 id="cp-albums">Albums {albums.length > 0 && <span className="muted">({albums.length})</span>}</h2>
              </div>
            </div>
            {albums.length === 0 ? (
              <p className="empty">No albums yet. Join the club to hear when the first one is posted.</p>
            ) : (
              <div className="album-grid">
                {albums.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {past.length > 0 && (
        <section className="cp-section cp-white" aria-labelledby="cp-past">
          <div className="cp-inner">
            <div className="home-head">
              <div>
                <span className="home-kicker">Already happened</span>
                <h2 id="cp-past">Past events</h2>
              </div>
            </div>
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
          </div>
        </section>
      )}

      {club.gallery.length > 0 && (
        <section className="cp-section cp-cream" aria-labelledby="cp-gallery">
          <div className="cp-inner">
            <div className="home-head">
              <div>
                <span className="home-kicker">Photos</span>
                <h2 id="cp-gallery">Gallery</h2>
              </div>
            </div>
            <Gallery photos={club.gallery} />
          </div>
        </section>
      )}
    </ClubPage>
  );
}
