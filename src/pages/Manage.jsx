import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useLoad } from "../useLoad";
import Notice from "../components/Notice";
import ClubForm from "./manage/ClubForm";
import ManageEvents from "./manage/ManageEvents";
import GalleryManager from "./manage/GalleryManager";
import ClubAdmins from "./manage/ClubAdmins";
import { useAuth } from "../auth-context";

const TABS = [
  ["events", "Events"],
  ["profile", "Club details"],
  ["gallery", "Gallery"],
  ["admins", "Admins"],
];

export default function Manage() {
  const { user } = useAuth();
  const isSuper = user.role === "SUPER_ADMIN";
  const [params, setParams] = useSearchParams();
  const loadClubs = useCallback(() => api.get("/me/managed/clubs"), []);
  const { data: clubs, error: clubsError, reload: reloadClubs } = useLoad(loadClubs);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState({ type: "success", text: "" });

  const wanted = params.get("club");
  const club = clubs?.find((c) => c.id === wanted) ?? clubs?.[0] ?? null;
  const tab = TABS.some(([key]) => key === params.get("tab")) ? params.get("tab") : "events";

  const notify = useCallback((text, type = "success") => setNotice({ text, type }), []);
  const go = (changes) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
    setNotice({ type: "success", text: "" });
  };

  const createClub = async (values) => {
    const created = await api.post("/clubs", values);
    setCreating(false);
    reloadClubs();
    go({ club: created.id, tab: "admins" });
    notify(`Club "${created.name}" created. Now choose who will run it.`);
  };

  const saveClub = async (values) => {
    await api.put(`/clubs/${club.id}`, values);
    reloadClubs();
    notify("Club details saved.");
  };

  return (
    <>
      <header className="page-head page-head-row">
        <div>
          <h1>{isSuper ? "Manage clubs" : clubs?.length === 1 ? "Manage your club" : "Manage your clubs"}</h1>
          <p className="lead">
            {isSuper
              ? "Create clubs, choose their admins, and help with anything a club needs."
              : "Add events, decide what to ask students, and keep your club page and gallery up to date."}
          </p>
        </div>
        {isSuper && clubs?.length > 0 && !creating && (
          <button type="button" className="btn btn-ghost" onClick={() => setCreating(true)}>
            + New club
          </button>
        )}
      </header>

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

      {isSuper && (creating || clubs?.length === 0) && (
        <section className="panel">
          <h2 className="panel-title">Create a new club</h2>
          <p className="muted">All fields are required. You can change them later under “Club details”.</p>
          <ClubForm
            submitLabel="Create club"
            onSubmit={createClub}
            onCancel={clubs?.length ? () => setCreating(false) : null}
          />
        </section>
      )}

      {club && (
        <>
          <div className="manage-bar">
            {clubs.length > 1 ? (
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
            <Link to={`/clubs/${club.id}`} className="btn btn-ghost btn-small">
              View public page
            </Link>
          </div>

          <div className="tabs" role="tablist" aria-label="Club sections">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={tab === key ? "tab active" : "tab"}
                onClick={() => go({ tab: key, club: club.id })}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "events" && <ManageEvents key={club.id} club={club} notify={notify} />}
          {tab === "profile" && (
            <section className="panel">
              <h2 className="panel-title">Club details</h2>
              <ClubForm key={club.id} initial={club} submitLabel="Save changes" onSubmit={saveClub} />
            </section>
          )}
          {tab === "gallery" && <GalleryManager key={club.id} club={club} notify={notify} />}
          {tab === "admins" && <ClubAdmins key={club.id} club={club} onChanged={reloadClubs} notify={notify} />}
        </>
      )}
    </>
  );
}
