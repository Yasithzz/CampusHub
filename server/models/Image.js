import mongoose from "mongoose";

// Uploaded pictures (event images, club covers, gallery photos) are stored in MongoDB,
// so the app needs no extra file storage service. The browser shrinks them before upload.
const imageSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.models.Image || mongoose.model("Image", imageSchema);
