import { Router } from "express";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import { assertCanManage, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { isObjectId } from "../validate.js";
import { clubDto, eventDto, userDto } from "../serialize.js";

const router = Router();

router.get("/", requireAuth, (req, res) => res.json(userDto(req.user)));

router.get(
  "/events",
  requireAuth,
  asyncHandler(async (req, res) => {
    const registrations = await Registration.find({ user: req.user._id })
      .populate({ path: "event", populate: { path: "club", select: "name" } })
      .lean();
    const events = registrations
      .map((r) => r.event)
      .filter(Boolean)
      .sort((a, b) => new Date(a.eventDate) - new Date(b.eventDate));
    res.json(events.map(eventDto));
  })
);

router.get(
  "/clubs",
  requireAuth,
  asyncHandler(async (req, res) => {
    const clubs = await Club.find({ members: req.user._id }, { gallery: 0 }).sort({ name: 1 }).populate("admin", "name").lean();
    res.json(clubs.map((c) => clubDto(c, req.user)));
  })
);

router.get(
  "/managed/clubs",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const filter = req.user.role === "SUPER_ADMIN" ? {} : { admin: req.user._id };
    const clubs = await Club.find(filter, { gallery: 0 }).sort({ name: 1 }).populate("admin", "name").lean();
    res.json(clubs.map((c) => clubDto(c, req.user)));
  })
);

router.get(
  "/managed/events/:id/registrations",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Event not found");
    const event = await Event.findById(req.params.id).populate("club", "name admin").lean();
    if (!event) throw new HttpError(404, "Event not found");
    assertCanManage(req.user, event.club);

    const registrations = await Registration.find({ event: event._id })
      .sort({ createdAt: 1 })
      .populate("user", "name email")
      .lean();

    // One column per question; answers to questions that were later removed keep their own column.
    const columns = (event.fields ?? []).map((f) => ({ id: String(f._id), label: f.label }));
    const known = new Set(columns.map((c) => c.id));
    for (const r of registrations) {
      for (const a of r.answers ?? []) {
        const id = String(a.field);
        if (!known.has(id)) {
          known.add(id);
          columns.push({ id, label: `${a.label} (removed question)` });
        }
      }
    }

    res.json({
      event: eventDto(event),
      columns,
      list: registrations
        .filter((r) => r.user)
        .map((r) => ({
          userId: String(r.user._id),
          name: r.user.name,
          email: r.user.email,
          studentId: r.studentId || "",
          registeredAt: new Date(r.createdAt).toISOString(),
          answers: Object.fromEntries((r.answers ?? []).map((a) => [String(a.field), a.value])),
        })),
    });
  })
);

export default router;
