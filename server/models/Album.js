import mongoose from "mongoose";

// Photo albums: how photo & media clubs share their work, like posts on a page.
// An album can mention the CampusHub event it was taken at, from any club.

const photoSchema = new mongoose.Schema(
  {
    image: { type: mongoose.Schema.Types.ObjectId, ref: "Image", required: true },
    caption: { type: String, default: "", maxlength: 200 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const albumSchema = new mongoose.Schema(
  {
    club: { type: mongoose.Schema.Types.ObjectId, ref: "Club", required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: "", maxlength: 1000 },
    // Optional: the event the photos were taken at.
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event" },
    photos: [photoSchema],
    // The photo shown on the album card; the first photo when not chosen.
    cover: { type: mongoose.Schema.Types.ObjectId },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    // Kept in step with the AlbumLike and AlbumComment collections.
    likeCount: { type: Number, default: 0, min: 0 },
    commentCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

albumSchema.index({ club: 1, createdAt: -1 });
albumSchema.index({ event: 1 });

export default mongoose.models.Album || mongoose.model("Album", albumSchema);
