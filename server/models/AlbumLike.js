import mongoose from "mongoose";

// One like from one person on one album. The album keeps the count in likeCount.
const albumLikeSchema = new mongoose.Schema(
  {
    album: { type: mongoose.Schema.Types.ObjectId, ref: "Album", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// A person likes an album at most once.
albumLikeSchema.index({ album: 1, user: 1 }, { unique: true });

export default mongoose.models.AlbumLike || mongoose.model("AlbumLike", albumLikeSchema);
