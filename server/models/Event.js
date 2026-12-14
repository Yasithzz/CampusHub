import mongoose from "mongoose";

export const FIELD_TYPES = ["text", "textarea", "number", "email", "phone", "select"];

// An extra question the club admin asks everyone who registers for this event.
const fieldSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, enum: FIELD_TYPES, default: "text" },
  required: { type: Boolean, default: false },
  options: [{ type: String, maxlength: 100 }],
});

// A kind of ticket sold for an event, e.g. "Single" or "Couple package", with its price in LKR.
// admits is how many people one ticket lets in (2 for a couple), and each of them takes a place.
// limit, when set, caps how many tickets of this type are sold. taken counts tickets sold or held,
// and left (limit - taken) is kept beside it so a hold can check it atomically.
const ticketTypeSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 60 },
  price: { type: Number, required: true, min: 1 },
  admits: { type: Number, default: 1, min: 1 },
  limit: { type: Number, min: 1 },
  taken: { type: Number, default: 0 },
  left: { type: Number },
});

const eventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, default: "", maxlength: 2000 },
    eventDate: { type: Date, required: true },
    // When it finishes. Events made before end times were added have none.
    endDate: { type: Date },
    venue: { type: String, required: true, trim: true, maxlength: 150 },
    capacity: { type: Number, required: true, min: 1 },
    // Seats still available. Registering decrements it atomically, so two people
    // can never take the last seat at the same time.
    seatsLeft: { type: Number, required: true, min: 0 },
    // Registration closes at this time (older events without it close when they start).
    registrationDeadline: { type: Date },
    // Shown in the Spotlight on the home page. A club can feature one event at a time.
    featured: { type: Boolean, default: false },
    // Called off by the club. The event stays visible, marked cancelled, with the reason.
    cancelled: { type: Boolean, default: false },
    cancelReason: { type: String, default: "", maxlength: 300 },
    // Postponed: the date it was first planned for, and why it moved.
    postponedFrom: { type: Date },
    postponeReason: { type: String, default: "", maxlength: 300 },
    // Students see a started event as "Happening now" only after one of the club's admins
    // approves it: when, and by whom.
    liveApprovedAt: { type: Date },
    liveApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    image: { type: mongoose.Schema.Types.ObjectId, ref: "Image" },
    // More pictures of the event, shown on its page.
    photos: [{ type: mongoose.Schema.Types.ObjectId, ref: "Image" }],
    fields: [fieldSchema],
    // Ticketed events sell tickets instead of free registration. capacity is then the most
    // people the venue holds, and seatsLeft the places still free: a couple ticket takes two.
    ticketed: { type: Boolean, default: false },
    ticketTypes: [ticketTypeSchema],
    // People the club admins let scan tickets at the door, besides themselves.
    scanners: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    club: { type: mongoose.Schema.Types.ObjectId, ref: "Club", required: true },
  },
  { timestamps: true }
);

eventSchema.index({ club: 1, eventDate: 1 });
eventSchema.index({ eventDate: 1 });

export default mongoose.models.Event || mongoose.model("Event", eventSchema);
