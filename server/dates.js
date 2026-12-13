// Dates in notifications are written in Sri Lanka time, where CampusHub is used.
const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Colombo",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** e.g. "Fri 18 Dec, 3:00 pm" */
export const formatWhen = (date) => formatter.format(new Date(date));
