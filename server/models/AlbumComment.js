import mongoose from "mongoose";

// A comment on an album. The album keeps the count in commentCount.
export const MAX_COMMENT_LENGTH = 500;

const albumCommentSchema = new mongoose.Schema(
  {
    album: { type: mongoose.Schema.Types.ObjectId, ref: "Album", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, trim: true, maxlength: MAX_COMMENT_LENGTH },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

albumCommentSchema.index({ album: 1, createdAt: 1 });
// For the "too many comments in a minute" check.
albumCommentSchema.index({ user: 1, createdAt: -1 });

export default mongoose.models.AlbumComment || mongoose.model("AlbumComment", albumCommentSchema);
