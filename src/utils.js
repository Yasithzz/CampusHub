export const isPast = (iso) => new Date(iso).getTime() < Date.now();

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
