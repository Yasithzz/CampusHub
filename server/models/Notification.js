import mongoose from "mongoose";

export const NOTIFICATION_TYPES = [
  "new_event",
  "event_changed",
  "event_cancelled",
  "event_postponed",
  "registration_extended",
  "registered",
  "reminder",
  "new_album",
  "album_comment",
  "ticket_purchased",
  "scanner_added",
  "event_live",
  "live_request",
  "event_full",
  "club_created",
  "club_admin",
  "club_closed",
  "member_removed",
  "join_request",
  "join_approved",
  "join_declined",
  "role_changed",
  "security",
];

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, default: "", maxlength: 500 },
    link: { type: String, default: "" },
    read: { type: Boolean, default: false },
    // Cleared from the list. One-off notifications are kept hidden so they are not made again.
    hidden: { type: Boolean, default: false },
    // Stops the same one-off notification (such as an event reminder) being made twice.
    key: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: "string" } } });
// Old notifications are removed after 90 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

export default mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
