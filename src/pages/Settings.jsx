import { useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth-context";
import Notice from "../components/Notice";
import PhotoBanner from "../components/PhotoBanner";
import StudentIdInput from "../components/StudentIdInput";
import { roleLabel } from "../utils";
import { AVATAR_SIDE, MAX_FILE_MB, uploadAvatar } from "../images";
import Avatar from "../components/Avatar";

/** One form with its own save button and messages. */
function useSaver() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const run = async (action, message) => {
    setBusy(true);
    setError("");
    setDone("");
    try {
      await action();
      setDone(message);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, done, run };
}

/** Profile picture: shown in the top bar, and to club admins and super admins in their lists. */
function PictureForm({ user, onSaved }) {
  const { busy, error, done, run } = useSaver();

  const choose = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    run(async () => onSaved(await uploadAvatar(file)), "Your profile picture was updated.");
  };

  const remove = () =>
    run(async () => onSaved(await api.del("/me/avatar")), "Your profile picture was removed.");

  return (
    <section className="panel settings-panel">
      <h2 className="panel-title">Profile picture</h2>
      <div className="picture-row">
        <Avatar name={user.name} imageId={user.avatarId} className="user-avatar avatar-xl" />
        <div className="picture-actions">
          <div className="form-actions">
            <label className={`btn btn-small ${user.avatarId ? "btn-ghost" : "btn-primary"}`} aria-disabled={busy}>
              {busy ? "Saving…" : user.avatarId ? "Change picture" : "Add a picture"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={choose}
                disabled={busy}
                className="visually-hidden"
              />
            </label>
            {user.avatarId && (
              <button type="button" className="btn btn-ghost btn-small" onClick={remove} disabled={busy}>
                Remove
              </button>
            )}
          </div>
          <small className="hint">
            JPG, PNG or WebP, up to {MAX_FILE_MB} MB. The middle of the photo is cut to a {AVATAR_SIDE} × {AVATAR_SIDE}{" "}
            px square.
          </small>
        </div>
      </div>
      <Notice>{error}</Notice>
      <Notice type="success">{done}</Notice>
    </section>
  );
}

function ProfileForm({ user, onSaved }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [studentId, setStudentId] = useState(user.studentId);
  const [password, setPassword] = useState("");
  const { busy, error, done, run } = useSaver();
  const emailChanged = email.trim().toLowerCase() !== user.email;
  const needsStudentId = user.role === "STUDENT" || Boolean(user.studentId);

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const account = await api.put("/me/profile", {
        name,
        email,
        studentId,
        ...(emailChanged ? { currentPassword: password } : {}),
      });
      onSaved(account);
      setPassword("");
    }, "Your details were saved.");
  };

  return (
    <form className="panel settings-panel" onSubmit={submit}>
      <h2 className="panel-title">Your details</h2>
      <label className="field">
        <span>Full name</span>
        <input required maxLength={100} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Email</span>
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {emailChanged && (
        <label className="field">
          <span>Current password</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <small className="hint">To keep your account safe, enter your password to change your email.</small>
        </label>
      )}
      {needsStudentId ? (
        <StudentIdInput value={studentId} onChange={setStudentId} />
      ) : (
        <label className="field">
          <span>Student ID (optional for {roleLabel(user.role).toLowerCase()}s)</span>
          <input
            maxLength={30}
            pattern="[A-Za-z0-9/]+"
            autoCapitalize="characters"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value.replace(/[^A-Za-z0-9/]/g, "").toUpperCase())}
          />
        </label>
      )}
      <p className="hint block settings-note">
        Event registrations you already made keep the student ID they were made with.
      </p>
      <Notice>{error}</Notice>
      <Notice type="success">{done}</Notice>
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Saving…" : "Save details"}
      </button>
    </form>
  );
}

function PasswordForm({ onSaved }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const { busy, error, done, run } = useSaver();
  const mismatch = confirm.length > 0 && next !== confirm;

  const submit = async (e) => {
    e.preventDefault();
    if (next !== confirm) return;
    const ok = await run(async () => {
      const { token, user } = await api.put("/me/password", { currentPassword: current, newPassword: next });
      onSaved(user, token);
    }, "Your password was changed. You were logged out on your other devices.");
    if (ok) {
      setCurrent("");
      setNext("");
      setConfirm("");
    }
  };

  return (
    <form className="panel settings-panel" onSubmit={submit}>
      <h2 className="panel-title">Change password</h2>
      <label className="field">
        <span>Current password</span>
        <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </label>
      <label className="field">
        <span>New password (at least 6 characters)</span>
        <input type="password" required minLength={6} maxLength={100} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </label>
      <label className="field">
        <span>Type the new password again</span>
        <input
          type="password"
          required
          autoComplete="new-password"
          aria-invalid={mismatch}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        {mismatch && <small className="field-error">The two new passwords are not the same.</small>}
      </label>
      <Notice>{error}</Notice>
      <Notice type="success">{done}</Notice>
      <button type="submit" className="btn btn-primary" disabled={busy || mismatch}>
        {busy ? "Changing…" : "Change password"}
      </button>
    </form>
  );
}

const CHOICES = [
  { key: "newEvents", label: "New events", hint: "When a club you joined adds an event or gives more time to register." },
  { key: "eventUpdates", label: "Event changes", hint: "When an event you registered for moves to a new time or venue, is postponed, or is cancelled." },
  { key: "registrations", label: "Registration confirmations", hint: "When you register for an event." },
  { key: "reminders", label: "Reminders", hint: "A day before an event you registered for." },
  {
    key: "clubActivity",
    label: "Club activity",
    hint: "When a student asks to join a club you run, or an event you run is full.",
    admins: true,
  },
];

function NotificationForm({ user, onSaved }) {
  const { busy, error, done, run } = useSaver();
  const choices = CHOICES.filter((c) => !c.admins || user.role !== "STUDENT");

  const toggle = (key, on) =>
    run(async () => onSaved(await api.put("/me/notification-settings", { [key]: on })), "Notification settings saved.");

  return (
    <section className="panel settings-panel">
      <h2 className="panel-title">Notifications</h2>
      <p className="hint block settings-intro">
        Choose what CampusHub tells you about. Alerts about your account, such as a password change, are always sent.
      </p>
      <ul className="toggle-list">
        {choices.map((c) => (
          <li key={c.key}>
            <label className="toggle">
              <input
                type="checkbox"
                role="switch"
                checked={user.notificationSettings?.[c.key] !== false}
                disabled={busy}
                onChange={(e) => toggle(c.key, e.target.checked)}
              />
              <span className="toggle-text">
                <strong>{c.label}</strong>
                <small>{c.hint}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Notice>{error}</Notice>
      <Notice type="success">{done}</Notice>
    </section>
  );
}

export default function Settings() {
  const { user, updateAccount } = useAuth();
  return (
    <>
      <PhotoBanner image="/images/banner-me.webp" focus="center 22%">
        <h1>Settings</h1>
        <p className="lead">
          Signed in as {user.email} · {roleLabel(user.role)}
        </p>
      </PhotoBanner>
      <div className="settings-grid">
        <div>
          <PictureForm user={user} onSaved={updateAccount} />
          <ProfileForm user={user} onSaved={updateAccount} />
          <PasswordForm onSaved={updateAccount} />
        </div>
        <NotificationForm user={user} onSaved={updateAccount} />
      </div>
    </>
  );
}
