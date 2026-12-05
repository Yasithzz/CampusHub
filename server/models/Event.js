import mongoose from "mongoose";

const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, default: "", maxlength: 2000 },
    eventDate: { type: Date, required: true },
    venue: { type: String, required: true, trim: true, maxlength: 150 },
    capacity: { type: Number, required: true, min: 1 },
    // Seats still available. Registering decrements it atomically, so two people
    // can never take the last seat at the same time.
    seatsLeft: { type: Number, required: true, min: 0 },
    club: { type: mongoose.Schema.Types.ObjectId, ref: "Club", required: true },
  },
  { timestamps: true }
);

eventSchema.index({ club: 1, eventDate: 1 });
eventSchema.index({ eventDate: 1 });

export default mongoose.models.Event || mongoose.model("Event", eventSchema);
