import mongoose from "mongoose";

export const ROLES = ["STUDENT", "CLUB_ADMIN", "SUPER_ADMIN"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    role: { type: String, enum: ROLES, default: "STUDENT" },
  },
  { timestamps: true }
);

export default mongoose.models.User || mongoose.model("User", userSchema);
