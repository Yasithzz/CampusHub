import { Router } from "express";
import { z } from "zod";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import { assertCanManage, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { answersSchema, eventSchema, isObjectId, parse, registrationWindowSchema } from "../validate.js";
import { eventDto, registrationDeadlineOf } from "../serialize.js";
import { assertImage, deleteImages } from "../images.js";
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

// Keep the ids of questions that already exist, so earlier answers stay linked to them.
const toFields = (fields) =>
  fields.map(({ id, label, type, required, options }) => ({
    ...(id ? { _id: id } : {}),
    label,
    type,
    required,
    options: type === "select" ? options : [],
  }));

const emailCheck = z.string().email();

/** Checks a student's answers against the event's questions and returns what to store. */
function checkAnswers(fields, answers) {
  return fields.map((field) => {
    const raw = answers[String(field._id)];
    const value = raw === undefined || raw === null ? "" : String(raw).trim();
    const name = `"${field.label}"`;
    if (!value) {
      if (field.required) throw new HttpError(400, `Please answer ${name}`);
    } else if (value.length > 1000) {
      throw new HttpError(400, `The answer to ${name} is too long`);
    } else if (field.type === "number" && !Number.isFinite(Number(value))) {
      throw new HttpError(400, `${name} must be a number`);
    } else if (field.type === "email" && !emailCheck.safeParse(value).success) {
      throw new HttpError(400, `${name} must be a valid email`);
    } else if (field.type === "phone" && !/^\+?[\d\s-]{7,20}$/.test(value)) {
      throw new HttpError(400, `${name} must be a valid phone number`);
    } else if (field.type === "select" && !field.options.includes(value)) {
      throw new HttpError(400, `Choose one of the options for ${name}`);
    }
    return { field: field._id, label: field.label, value };
  });
}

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
    const { clubId, imageId, fields, registrationDeadline, ...data } = parse(eventSchema, req.body);
    const club = await findClubOr404(clubId);
    assertCanManage(req.user, club);
    if (data.eventDate.getTime() <= Date.now()) throw new HttpError(400, "The event date must be in the future");
    if (!imageId) throw new HttpError(400, "Add an image for the event");
    await assertImage(imageId);

    const event = await Event.create({
      ...data,
      registrationDeadline: registrationDeadline ?? data.eventDate,
      image: imageId,
      fields: toFields(fields),
      club: club._id,
      seatsLeft: data.capacity,
    });
    res.status(201).json(eventDto(await withClub(event._id)));
  })
);

router.put(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertCanManage(req.user, await findClubOr404(String(event.club)));

    const { clubId, imageId, fields, registrationDeadline, ...data } = parse(eventSchema, req.body);
    const targetClub = await findClubOr404(clubId);
    assertCanManage(req.user, targetClub);

    const registered = event.capacity - event.seatsLeft;
    if (data.capacity < registered) {
      throw new HttpError(400, "Maximum registrations cannot be lower than the number of people already registered");
    }

    const oldImage = event.image;
    const changes = {
      ...data,
      registrationDeadline: registrationDeadline ?? data.eventDate,
      fields: toFields(fields),
      club: targetClub._id,
    };
    if (imageId && String(imageId) !== String(oldImage)) {
      await assertImage(imageId);
      changes.image = imageId;
    }

    // Shift seatsLeft atomically, so registrations made while this runs are not overwritten.
    const change = data.capacity - event.capacity;
    const updated = await Event.findOneAndUpdate(
      { _id: event._id, capacity: event.capacity, seatsLeft: { $gte: -change } },
      { $set: changes, $inc: { seatsLeft: change } }
    );
    if (!updated) throw new HttpError(409, "This event just changed. Please try again");
    if (changes.image && oldImage) await deleteImages([oldImage]);
    res.json(eventDto(await withClub(event._id)));
  })
);

// Close registration now, or extend / move the closing time.
router.put(
  "/:id/registration",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertCanManage(req.user, await findClubOr404(String(event.club)));
    const { closeNow, registrationDeadline } = parse(registrationWindowSchema, req.body);

    const now = Date.now();
    if (event.eventDate.getTime() <= now) throw new HttpError(400, "This event has already started");
    let deadline;
    if (closeNow) {
      deadline = new Date(now);
    } else {
      if (registrationDeadline.getTime() <= now) throw new HttpError(400, "Choose a closing time in the future");
      if (registrationDeadline > event.eventDate) {
        throw new HttpError(400, "Registration must close before the event starts");
      }
      deadline = registrationDeadline;
    }
    await Event.updateOne({ _id: event._id }, { $set: { registrationDeadline: deadline } });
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
    await deleteImages([event.image]);
    // Gallery photos from this event stay in the club gallery, just without the event link.
    await Club.updateOne(
      { _id: event.club },
      { $unset: { "gallery.$[photo].event": "" } },
      { arrayFilters: [{ "photo.event": event._id }] }
    );
    res.status(204).end();
  })
);

router.post(
  "/:id/register",
  requireAuth,
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    const now = Date.now();
    if (event.eventDate.getTime() < now) {
      throw new HttpError(400, "This event has already started");
    }
    if (new Date(registrationDeadlineOf(event)).getTime() <= now) {
      throw new HttpError(400, "Registration for this event is closed");
    }
    if (await Registration.exists({ event: event._id, user: req.user._id })) {
      throw new HttpError(409, "You are already registered for this event");
    }
    const { studentId, answers } = parse(answersSchema, req.body);
    const stored = checkAnswers(event.fields ?? [], answers);

    // Take a seat atomically: the update only matches while seats remain.
    const taken = await Event.findOneAndUpdate(
      { _id: event._id, seatsLeft: { $gt: 0 } },
      { $inc: { seatsLeft: -1 } }
    );
    if (!taken) throw new HttpError(409, "This event is full");

    try {
      await Registration.create({ event: event._id, user: req.user._id, studentId, answers: stored });
    } catch (err) {
      await Event.updateOne({ _id: event._id }, { $inc: { seatsLeft: 1 } });
      if (err.code === 11000) {
        throw new HttpError(409, "You are already registered for this event");
      }
      throw err;
    }
    // Remember it so the next registration form is filled in already.
    if (req.user.studentId !== studentId) {
      await User.updateOne({ _id: req.user._id }, { $set: { studentId } });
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
