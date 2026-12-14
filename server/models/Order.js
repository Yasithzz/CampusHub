import mongoose from "mongoose";

// A ticket purchase. While it is pending its tickets are held for the buyer; if it is not
// paid by expiresAt they go back on sale. A paid order gets its tickets.
export const ORDER_STATUSES = ["pending", "paid", "failed", "cancelled", "expired"];

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
    // Title and price are copied, so the order still reads right if the club edits the ticket types.
    items: [
      {
        _id: false,
        type: { type: mongoose.Schema.Types.ObjectId, required: true },
        title: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: { type: Number, required: true, min: 1 },
        admits: { type: Number, default: 1 },
      },
    ],
    quantity: { type: Number, required: true, min: 1 },
    // Places the order takes at the venue: tickets times the people each admits.
    people: { type: Number },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "LKR" },
    status: { type: String, enum: ORDER_STATUSES, default: "pending" },
    expiresAt: { type: Date, required: true },
    phone: { type: String, default: "", maxlength: 20 },
    // How it was paid: "payhere", or "demo" for test payments where no gateway is set up.
    method: { type: String, default: "" },
    paymentId: { type: String, default: "" },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

orderSchema.index({ status: 1, expiresAt: 1 });
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ event: 1, status: 1 });

export default mongoose.models.Order || mongoose.model("Order", orderSchema);
