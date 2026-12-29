export const isPast = (iso) => new Date(iso).getTime() < Date.now();

// Older events have no end time: they count as on for this many hours after they start.
export const LIVE_HOURS = 3;

/** When the event finishes: its end time, or LIVE_HOURS after the start for older events. */
export const endOf = (event) =>
  event.endDate ? new Date(event.endDate) : new Date(new Date(event.eventDate).getTime() + LIVE_HOURS * 3600000);

/** True from the moment an event starts until it ends (never for a cancelled one). */
export function isOnNow(event, now = Date.now()) {
  return !event.cancelled && new Date(event.eventDate).getTime() <= now && now < endOf(event).getTime();
}

/** "6:00 PM – 8:00 PM", or "6:00 PM – Tue 9:00 AM" when it ends on another day; just the start without an end time. */
export function timeRange(event) {
  const start = formatTime(event.eventDate);
  if (!event.endDate) return start;
  const from = new Date(event.eventDate);
  const to = new Date(event.endDate);
  const sameDay = from.toDateString() === to.toDateString();
  const end = sameDay ? formatTime(event.endDate) : `${to.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}, ${formatTime(event.endDate)}`;
  return `${start} – ${end}`;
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

/** Photo & media clubs share photo albums instead of running events. */
export const isPhotoClub = (club) => club?.kind === "photos";

export const CLUB_KINDS = [
  {
    value: "events",
    label: "Workshops & Events",
    text: "Runs workshops, meetups and competitions that students register for. Can keep a photo gallery too.",
  },
  {
    value: "photos",
    label: "Photo & media",
    text: "Posts photo albums, like a page. An album can mention the event it was taken at. No events to run.",
  },
];

/** "just now", "5 min ago", "3 h ago", or a date. */
export function timeAgo(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

export const photoCount = (n) => `${n} ${n === 1 ? "photo" : "photos"}`;

/** A price in Sri Lankan rupees, e.g. "LKR 1,500" or "LKR 2,500.50". */
export const lkr = (amount) =>
  `LKR ${Number(amount).toLocaleString("en-LK", {
    minimumFractionDigits: Number.isInteger(Number(amount)) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** The cheapest ticket of a ticketed event. */
export const fromPrice = (event) => (event.ticketTypes?.length ? Math.min(...event.ticketTypes.map((t) => t.price)) : null);

/** What a ticket's QR code holds; the scanner reads the code after the prefix. */
export const qrText = (code) => `CAMPUSHUB:${code}`;

/** A ticket code in groups of five, easier to read out at the door: ABCDE-FGHJK-… */
export const spaced = (code) => code.replace(/(.{5})(?=.)/g, "$1-");
