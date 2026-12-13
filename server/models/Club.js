import mongoose from "mongoose";

const galleryItemSchema = new mongoose.Schema(
  {
    image: { type: mongoose.Schema.Types.ObjectId, ref: "Image", required: true },
    caption: { type: String, default: "", maxlength: 200 },
    // optional: the event the photo was taken at
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const clubSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // lower-cased copy of the name, used to keep club names unique ignoring case
    nameLower: { type: String, required: true, unique: true },
    description: { type: String, default: "", maxlength: 2000 },
    contactEmail: { type: String, default: "", maxlength: 200 },
    coverImage: { type: mongoose.Schema.Types.ObjectId, ref: "Image" },
    gallery: [galleryItemSchema],
    admin: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

clubSchema.index({ admin: 1 });
clubSchema.index({ members: 1 });

export default mongoose.models.Club || mongoose.model("Club", clubSchema);
