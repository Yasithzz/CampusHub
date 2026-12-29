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
    // What the club does: "events" clubs run events students register for; "photos" clubs
    // (photography and media) share photo albums instead, like a page.
    kind: { type: String, enum: ["events", "photos"], default: "events" },
    contactEmail: { type: String, default: "", maxlength: 200 },
    // Whether people can comment on the club's albums. Likes are always on.
    albumComments: { type: Boolean, default: true },
    coverImage: { type: mongoose.Schema.Types.ObjectId, ref: "Image" },
    // Square club picture shown next to the name. Optional.
    logo: { type: mongoose.Schema.Types.ObjectId, ref: "Image" },
    gallery: [galleryItemSchema],
    // The students a super admin chose to run this club. A club can have several.
    admins: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Students who joined. Super admins are never members.
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Students who asked to join and are waiting for a club admin to approve them.
    joinRequests: [
      {
        _id: false,
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

clubSchema.index({ admins: 1 });
clubSchema.index({ members: 1 });
clubSchema.index({ "joinRequests.user": 1 });

export default mongoose.models.Club || mongoose.model("Club", clubSchema);
