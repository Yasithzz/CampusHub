import mongoose from "mongoose";

export const ROLES = ["STUDENT", "CLUB_ADMIN", "SUPER_ADMIN"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    role: { type: String, enum: ROLES, default: "STUDENT" },
    // Collected when the account is created; older accounts give it at their first event registration.
    studentId: { type: String, trim: true, maxlength: 30 },
    // Profile picture.
    avatar: { type: mongoose.Schema.Types.ObjectId, ref: "Image" },
    // Raised when the password changes, so tokens issued before that stop working.
    tokenVersion: { type: Number, default: 0 },
    // Kinds of notification the user wants; anything not set to false is on.
    notificationSettings: {
      newEvents: { type: Boolean, default: true },
      eventUpdates: { type: Boolean, default: true },
      registrations: { type: Boolean, default: true },
      reminders: { type: Boolean, default: true },
      clubActivity: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export default mongoose.models.User || mongoose.model("User", userSchema);
