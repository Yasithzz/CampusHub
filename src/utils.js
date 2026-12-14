export const isPast = (iso) => new Date(iso).getTime() < Date.now();

// Events have a start time but no end time, so an event counts as on for this many hours
// after it starts.
export const LIVE_HOURS = 3;

/** True from the moment an event starts until LIVE_HOURS later (never for a cancelled one). */
export function isOnNow(event, now = Date.now()) {
  const start = new Date(event.eventDate).getTime();
  return !event.cancelled && start <= now && now < start + LIVE_HOURS * 3600000;
}

/** On now, and one of the club's admins approved showing it as "Happening now". */
export const isLive = (event, now = Date.now()) => Boolean(event.liveApproved) && isOnNow(event, now);

/** "started 25 min ago", "started 2 hours ago". */
export function startedAgo(iso, now = Date.now()) {
  const minutes = Math.max(Math.round((now - new Date(iso).getTime()) / 60000), 0);
  if (minutes < 1) return "starting now";
  if (minutes < 60) return `started ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `started ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}

export const formatDateTime = (iso) =>
  new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export const toInputValue = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const roleLabel = (role) =>
  ({ STUDENT: "Student", CLUB_ADMIN: "Club admin", SUPER_ADMIN: "Super admin" })[role] || role;

export const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export const formatTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const formatShort = (iso) =>
  new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const canManageClub = (user, club) =>
  Boolean(user && club && (user.role === "SUPER_ADMIN" || (club.adminIds ?? []).includes(user.id)));

/** "Amaya", "Amaya and Ravi", "Amaya, Ravi and Nuwan" */
export const namesList = (people = []) => {
  const names = people.map((p) => p.name);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
};

/** The one label an event most needs right now, e.g. "Full" or "Few seats left" (null when nothing stands out). */
export function eventStatus(event) {
  const left = Math.max(event.capacity - event.registeredCount, 0);
  const percent = (event.registeredCount / event.capacity) * 100;
  if (event.cancelled) return { label: "Cancelled", tone: "cancelled" };
  if (isLive(event)) return { label: "Live now", tone: "live" };
  if (isOnNow(event)) return { label: "Started", tone: "muted" };
  if (isPast(event.eventDate)) return { label: "Finished", tone: "muted" };
  if (left === 0) return { label: "Full", tone: "full" };
  if (!event.registrationOpen) return { label: "Registration closed", tone: "closed" };
  if (percent >= 85) return { label: "Few seats left", tone: "hot" };
  return null;
}

/** "Good morning" / "Good afternoon" / "Good evening" for the current hour. */
export const greeting = (date = new Date()) =>
  date.getHours() < 12 ? "Good morning" : date.getHours() < 17 ? "Good afternoon" : "Good evening";

/** "in 3 days", "in 5 hours", "in 20 min", or "now". */
export function timeUntil(iso, now = Date.now()) {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60000);
  if (minutes <= 0) return "now";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `in ${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.round(hours / 24);
  return `in ${days} days`;
}
