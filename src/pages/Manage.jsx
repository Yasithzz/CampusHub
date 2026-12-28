import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, imageUrl } from "../api";
import { useLoad } from "../useLoad";
import { isPhotoClub, namesList } from "../utils";
import Avatar from "../components/Avatar";
import Notice from "../components/Notice";
import PhotoBanner from "../components/PhotoBanner";
import ClubForm from "./manage/ClubForm";
import ManageEvents from "./manage/ManageEvents";
import GalleryManager from "./manage/GalleryManager";
import AlbumsManager from "./manage/AlbumsManager";
import ClubAdmins from "./manage/ClubAdmins";
import ClubMembers from "./manage/ClubMembers";
import { useAuth } from "../auth-context";

// Club admins run the club day to day.
const CLUB_ADMIN_TABS = [
  ["events", "Events"],
  ["profile", "Club details"],
  ["gallery", "Gallery"],
  ["members", "Members"],
  ["admins", "Admins"],
];

// Super admins set clubs up, choose who runs them and keep an eye on them.
const SUPER_ADMIN_TABS = [
  ["admins", "Admins"],
  ["profile", "Club details"],
  ["members", "Members"],
  ["events", "Events"],
];

// Photo & media clubs post albums instead of running events and keeping a gallery.
const forClub = (tabs, club) =>
  isPhotoClub(club)
    ? tabs.filter(([key]) => key !== "gallery").map(([key, label]) => (key === "events" ? ["albums", "Albums"] : [key, label]))
    : tabs;

export default function Manage() {
  const { user } = useAuth();
  const isSuper = user.role === "SUPER_ADMIN";
  const allTabs = isSuper ? SUPER_ADMIN_TABS : CLUB_ADMIN_TABS;
  const [params, setParams] = useSearchParams();
  const loadClubs = useCallback(() => api.get("/me/managed/clubs"), []);
  const { data: clubs, error: clubsError, reload: reloadClubs } = useLoad(loadClubs);
  const [notice, setNotice] = useState({ type: "success", text: "" });

  const wanted = params.get("club");
  const creating = isSuper && params.get("new") === "1";
  // Super admins start from the list of every club; club admins go straight to their (first) club.
  const club = clubs?.find((c) => c.id === wanted) ?? (isSuper ? null : clubs?.[0] ?? null);
  const tabs = forClub(allTabs, club);
  const tab = tabs.some(([key]) => key === params.get("tab")) ? params.get("tab") : tabs[0][0];

  const notify = useCallback((text, type = "success") => setNotice({ text, type }), []);
  const go = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
    setNotice({ type: "success", text: "" });
  };

  const createClub = async (values) => {
    const created = await api.post("/clubs", values);
    reloadClubs();
    go({ new: null, club: created.id, tab: "admins" });
    notify(`Club "${created.name}" created. Now choose who will run it.`);
  };

  const saveClub = async (values) => {
    await api.put(`/clubs/${club.id}`, values);
    reloadClubs();
    notify("Club details saved.");
  };

  const closeClub = async () => {
    await api.del(`/clubs/${club.id}`);
    reloadClubs();
    go({ club: null, tab: null });
    notify(`${club.name} was closed. Its admins and members were told.`);
  };

  return (
    <>
      <PhotoBanner image={imageUrl(club?.coverImageId) ?? "/images/banner-clubs.webp"} focus={club?.coverImageId ? undefined : "center 62%"} row>
        <div className="page-banner-inner">
          <h1>{isSuper ? "Manage clubs" : clubs?.length === 1 ? "Manage your club" : "Manage your clubs"}</h1>
          <p className="lead">
            {isSuper
              ? "Create and close clubs, choose who runs each one, and keep an eye on their members and events."
              : isPhotoClub(club)
                ? "Post photo albums, look after your members, and keep your club page up to date."
                : "Add events, decide what to ask students, look after your members, and keep your club page and gallery up to date."}
          </p>
        </div>
        {isSuper && !creating && (
          <button type="button" className="btn btn-primary" onClick={() => go({ new: "1", club: null, tab: null })}>
            + New club
          </button>
        )}
      </PhotoBanner>

      <Notice>{clubsError}</Notice>
      <Notice type={notice.type}>{notice.text}</Notice>
      {clubs === null && !clubsError && <p className="empty">Loading…</p>}

      {!isSuper && clubs?.length === 0 && (
        <section className="panel empty-state">
          <h2 className="panel-title">You don't run a club yet</h2>
          <p className="muted">
            Clubs are created by a super admin, who then chooses each club's admins. Once you are added to a club, it
            will show up here.
          </p>
        </section>
      )}

      {creating && (
        <section className="panel">
          <h2 className="panel-title">Create a new club</h2>
          <p className="muted">
            Everything except the logo is required. Next, you will choose the students who run it.
          </p>
          <ClubForm submitLabel="Create club" onSubmit={createClub} onCancel={() => go({ new: null })} />
        </section>
      )}

      {isSuper && !club && !creating && clubs && <ClubsOverview clubs={clubs} onOpen={(id) => go({ club: id })} />}

      {club && !creating && (
        <>
          <div className="manage-bar">
            {isSuper ? (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => go({ club: null, tab: null })}>
                ← All clubs
              </button>
            ) : null}
            <div className="manage-club">
              <Avatar name={club.name} imageId={club.logoImageId} className="club-avatar" />
              {!isSuper && clubs.length > 1 ? (
                <label className="field club-select">
                  <span>Club</span>
                  <select value={club.id} onChange={(e) => go({ club: e.target.value })}>
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <h2>{club.name}</h2>
              )}
            </div>
            <Link to={`/clubs/${club.id}`} className="btn btn-ghost btn-small">
              View public page
            </Link>
          </div>

          <div className="tabs" role="tablist" aria-label="Club sections">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={tab === key ? "tab active" : "tab"}
                onClick={() => go({ tab: key, club: club.id, album: null })}
              >
                {label}
                {key === "members" && club.requestCount > 0 && (
                  <span className="tab-count" aria-label={`, ${club.requestCount} waiting to join`}>
                    {club.requestCount}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tab === "albums" && (
            <AlbumsManager
              key={club.id}
              club={club}
              notify={notify}
              oversee={isSuper}
              openId={params.get("album")}
              onOpen={(albumId) => go({ album: albumId })}
            />
          )}
          {tab === "events" && <ManageEvents key={club.id} club={club} notify={notify} oversee={isSuper} />}
          {tab === "profile" && (
            <>
              <section className="panel">
                <h2 className="panel-title">Club details</h2>
                <ClubForm key={club.id} initial={club} submitLabel="Save changes" onSubmit={saveClub} />
              </section>
              {isSuper && <CloseClub key={club.id} club={club} onClose={closeClub} />}
            </>
          )}
          {tab === "gallery" && <GalleryManager key={club.id} club={club} notify={notify} />}
          {tab === "members" && <ClubMembers key={club.id} club={club} onChanged={reloadClubs} notify={notify} />}
          {tab === "admins" && <ClubAdmins key={club.id} club={club} onChanged={reloadClubs} notify={notify} />}
        </>
      )}
    </>
  );
}

/** Every club at a glance, for super admins. Clubs without an admin are flagged. */
function ClubsOverview({ clubs, onOpen }) {
  if (clubs.length === 0) {
    return (
      <section className="panel empty-state">
        <h2 className="panel-title">No clubs yet</h2>
        <p className="muted">Create the first club with “+ New club”, then choose the students who will run it.</p>
      </section>
    );
  }
  const withoutAdmins = clubs.filter((c) => c.admins.length === 0).length;
  return (
    <>
      <p className="result-count">
        {clubs.length} {clubs.length === 1 ? "club" : "clubs"}
        {withoutAdmins > 0 && ` · ${withoutAdmins} without an admin`}
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Club</th>
              <th>Run by</th>
              <th className="num">Members</th>
              <th className="num">Waiting to join</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {clubs.map((c) => (
              <tr key={c.id}>
                <td>
                  <span className="user-cell">
                    <Avatar name={c.name} imageId={c.logoImageId} className="club-avatar club-avatar-sm" />
                    {c.name}
                    {isPhotoClub(c) && <span className="tag tag-photo">Photo &amp; media</span>}
                  </span>
                </td>
                <td>
                  {c.admins.length ? namesList(c.admins) : <span className="badge badge-warn">No admin yet</span>}
                </td>
                <td className="num">{c.memberCount}</td>
                <td className="num">{c.requestCount || <span className="muted">—</span>}</td>
                <td className="cell-actions">
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => onOpen(c.id)}>
                    Manage
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Closing a club deletes it for good, so the super admin types its name first. */
function CloseClub({ club, onClose }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const matches = typed.trim().toLowerCase() === club.name.toLowerCase();

  const submit = async (e) => {
    e.preventDefault();
    if (!matches) return;
    setBusy(true);
    setError("");
    try {
      await onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <section className="panel danger-zone">
      <h2 className="panel-title">Close this club</h2>
      <p className="muted">
        This deletes {club.name} for good: its page, events, registrations, gallery and albums. Its admins and members are told.
        Admins who run no other club become students again.
      </p>
      <form onSubmit={submit}>
        <label className="field">
          <span>Type “{club.name}” to confirm</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
        <Notice>{error}</Notice>
        <button type="submit" className="btn btn-danger" disabled={!matches || busy}>
          {busy ? "Closing…" : "Close club"}
        </button>
      </form>
    </section>
  );
}
