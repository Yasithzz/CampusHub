import { Router } from "express";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import { assertCanManage, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { eventSchema, isObjectId, parse } from "../validate.js";
import { eventDto } from "../serialize.js";
import { findClubOr404 } from "./clubs.js";

const router = Router();

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function findEventOr404(id) {
  if (!isObjectId(id)) throw new HttpError(404, "Event not found");
  const event = await Event.findById(id);
  if (!event) throw new HttpError(404, "Event not found");
  return event;
}

const withClub = (id) => Event.findById(id).populate("club", "name").lean();

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.clubId) {
      const clubId = String(req.query.clubId);
      if (!isObjectId(clubId)) return res.json([]);
      filter.club = clubId;
    }
    const q = String(req.query.q ?? "").trim();
    if (q) {
      const pattern = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ title: pattern }, { venue: pattern }];
    }
    const events = await Event.find(filter).sort({ eventDate: 1 }).populate("club", "name").lean();
    return res.json(events.map(eventDto));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Event not found");
    const event = await withClub(req.params.id);
    if (!event) throw new HttpError(404, "Event not found");
    res.json(eventDto(event));
  })
);

router.post(
  "/",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const { clubId, ...data } = parse(eventSchema, req.body);
    const club = await findClubOr404(clubId);
    assertCanManage(req.user, club);
    const event = await Event.create({ ...data, club: club._id, seatsLeft: data.capacity });
    res.status(201).json(eventDto(await withClub(event._id)));
  })
);

router.put(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertCanManage(req.user, await findClubOr404(String(event.club)));

    const { clubId, ...data } = parse(eventSchema, req.body);
    const targetClub = await findClubOr404(clubId);
    assertCanManage(req.user, targetClub);

    const registered = event.capacity - event.seatsLeft;
    if (data.capacity < registered) {
      throw new HttpError(400, "Seats cannot be lower than the number of people already registered");
    }

    // Shift seatsLeft atomically, so registrations made while this runs are not overwritten.
    const change = data.capacity - event.capacity;
    const updated = await Event.findOneAndUpdate(
      { _id: event._id, capacity: event.capacity, seatsLeft: { $gte: -change } },
      { $set: { ...data, club: targetClub._id }, $inc: { seatsLeft: change } }
    );
    if (!updated) throw new HttpError(409, "This event just changed. Please try again");
    res.json(eventDto(await withClub(event._id)));
  })
);

router.delete(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertCanManage(req.user, await findClubOr404(String(event.club)));
    await Registration.deleteMany({ event: event._id });
    await event.deleteOne();
    res.status(204).end();
  })
);

router.post(
  "/:id/register",
  requireAuth,
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    if (event.eventDate.getTime() < Date.now()) {
      throw new HttpError(400, "This event has already started");
    }
    if (await Registration.exists({ event: event._id, user: req.user._id })) {
      throw new HttpError(409, "You are already registered for this event");
    }

    // Take a seat atomically: the update only matches while seats remain.
    const taken = await Event.findOneAndUpdate(
      { _id: event._id, seatsLeft: { $gt: 0 } },
      { $inc: { seatsLeft: -1 } }
    );
    if (!taken) throw new HttpError(409, "This event is full");

    try {
      await Registration.create({ event: event._id, user: req.user._id });
    } catch (err) {
      await Event.updateOne({ _id: event._id }, { $inc: { seatsLeft: 1 } });
      if (err.code === 11000) {
        throw new HttpError(409, "You are already registered for this event");
      }
      throw err;
    }
    res.status(204).end();
  })
);

router.delete(
  "/:id/register",
  requireAuth,
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    const removed = await Registration.findOneAndDelete({ event: event._id, user: req.user._id });
    if (!removed) throw new HttpError(404, "You are not registered for this event");
    await Event.updateOne({ _id: event._id }, { $inc: { seatsLeft: 1 } });
    res.status(204).end();
  })
);

export default router;
