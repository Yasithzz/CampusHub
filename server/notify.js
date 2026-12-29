import Notification from "./models/Notification.js";
import User from "./models/User.js";

/**
 * Which setting turns each kind of notification off. Kinds not listed here
 * (role changes, password and email changes) are always sent.
 */
const PREFERENCE_OF = {
  new_event: "newEvents",
  registration_extended: "newEvents",
  event_changed: "eventUpdates",
  event_cancelled: "eventUpdates",
  event_postponed: "eventUpdates",
  registered: "registrations",
  reminder: "reminders",
  event_live: "reminders",
  event_full: "clubActivity",
  live_request: "clubActivity",
  join_request: "clubActivity",
  new_album: "clubActivity",
  album_comment: "clubActivity",
  club_created: "clubActivity",
  // club_admin, club_closed and member_removed change what the person can do, so they are always sent.
  // ticket_purchased is a receipt for money paid, and scanner_added gives a job at the door: always sent.
};

export const NOTIFICATION_SETTINGS = ["newEvents", "eventUpdates", "registrations", "reminders", "clubActivity"];

/** Sends one notification to each of the given users who have not turned that kind off. */
export async function notify(userIds, { type, title, body = "", link = "" }) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (ids.length === 0) return;
  const pref = PREFERENCE_OF[type];
  const filter = { _id: { $in: ids } };
  if (pref) filter[`notificationSettings.${pref}`] = { $ne: false };
  const users = await User.find(filter, { _id: 1 }).lean();
  if (users.length === 0) return;
  await Notification.insertMany(users.map((u) => ({ user: u._id, type, title, body, link })));
}

/** Like notify, but never lets a notification failure undo the action that caused it. */
export async function notifySafely(userIds, message) {
  try {
    await notify(userIds, message);
  } catch (err) {
    console.error("Could not send notification:", err.message);
  }
}
