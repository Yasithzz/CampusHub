import mongoose from "mongoose";

// One ticket from a paid order. Its QR code holds the code, which is checked at the door:
// a ticket lets one person (or, for a package, one group) in once.
const ticketSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    typeTitle: { type: String, required: true },
    price: { type: Number, required: true },
    admits: { type: Number, default: 1 },
    status: { type: String, enum: ["valid", "used"], default: "valid" },
    usedAt: { type: Date },
    usedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ticketSchema.index({ event: 1, status: 1 });
ticketSchema.index({ user: 1, createdAt: -1 });

export default mongoose.models.Ticket || mongoose.model("Ticket", ticketSchema);
