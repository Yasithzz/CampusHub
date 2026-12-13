import mongoose from "mongoose";

const registrationSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    studentId: { type: String, trim: true, maxlength: 30 },
    // Answers to the event's extra questions. The label is copied so the answer still
    // makes sense if the club admin later renames or removes the question.
    answers: [
      {
        _id: false,
        field: { type: mongoose.Schema.Types.ObjectId, required: true },
        label: { type: String, required: true },
        value: { type: String, default: "" },
      },
    ],
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// One registration per person per event.
registrationSchema.index({ event: 1, user: 1 }, { unique: true });
registrationSchema.index({ user: 1 });

export default mongoose.models.Registration || mongoose.model("Registration", registrationSchema);
