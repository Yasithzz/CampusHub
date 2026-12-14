import mongoose from "mongoose";

// A password reset in progress: the emailed code (hashed), how many wrong guesses were made,
// and, once the code is right, the token that lets the new password be set. It expires by itself.
const passwordResetSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    tokenHash: { type: String },
    // When the last code was emailed: another is sent only a minute later.
    sentAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.PasswordReset || mongoose.model("PasswordReset", passwordResetSchema);
