import { Router } from "express";
import { z } from "zod";
import Album from "../models/Album.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import Ticket from "../models/Ticket.js";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import { assertCanManage, assertRunsClub, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import {
  answersSchema,
  cancelEventSchema,
  eventSchema,
  featureSchema,
  liveSchema,
  isObjectId,
  parse,
  postponeEventSchema,
  registrationWindowSchema,
} from "../validate.js";
import { endOf, eventDto, inLiveWindow, registrationDeadlineOf } from "../serialize.js";
import { assertImage, deleteImages } from "../images.js";
import { findClubOr404 } from "./clubs.js";
import { notifySafely } from "../notify.js";
import { formatWhen } from "../dates.js";

const router = Router();

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function findEventOr404(id) {
  if (!isObjectId(id)) throw new HttpError(404, "Event not found");
  const event = await Event.findById(id);
  if (!event) throw new HttpError(404, "Event not found");
  return event;
}

/** Photo & media clubs share albums instead of running events. */
function assertRunsEvents(club) {
  if (club.kind === "photos") {
    throw new HttpError(400, "Photo & media clubs share albums instead of running events");
  }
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

/** Ticket types as stored, carrying over how many of each are already sold or held. */
const toTicketTypes = (types, taken = new Map()) =>
  types.map(({ id, title, price, admits, limit }) => {
    const n = (id && taken.get(String(id))) || 0;
    return { ...(id ? { _id: id } : {}), title, price, admits, taken: n, ...(limit ? { limit, left: limit - n } : {}) };
  });

/** Tickets of each type that are paid for or being paid for, by type id. */
async function takenByType(eventId) {
  const rows = await Order.aggregate([
    { $match: { event: eventId, status: { $in: ["paid", "pending"] } } },
    { $unwind: "$items" },
    { $group: { _id: "$items.type", n: { $sum: "$items.quantity" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

/** The extra photos must be uploaded images. */
async function assertImages(ids) {
  for (const id of ids) await assertImage(id);
}

const fromPrice = (types) => Math.min(...types.map((t) => t.price));
const lkr = (amount) => `LKR ${Number(amount).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;

const emailCheck = z.string().email();

const registeredUsers = async (eventId) =>
  (await Registration.find({ event: eventId }, { user: 1 }).lean()).map((r) => r.user);

const othersThan = (ids, user) => ids.filter((id) => String(id) !== String(user._id));

/** Cancelled events are kept for the record but can no longer be changed. */
function assertNotCancelled(event) {
  if (event.cancelled) throw new HttpError(400, "This event was cancelled, so it cannot be changed");
}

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
    // The Spotlight on the home page: featured events that have not started yet.
    if (req.query.featured === "1") {
      filter.featured = true;
      filter.cancelled = { $ne: true };
      filter.eventDate = { $gt: new Date() };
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
    const { clubId, imageId, fields, registrationDeadline, photoIds, ticketed, ticketTypes, ...data } = parse(
      eventSchema,
      req.body
    );
    const club = await findClubOr404(clubId);
    assertRunsClub(req.user, club);
    assertRunsEvents(club);
    if (data.eventDate.getTime() <= Date.now()) throw new HttpError(400, "The event date must be in the future");
    if (registrationDeadline && registrationDeadline.getTime() <= Date.now()) {
      throw new HttpError(400, "The registration closing time has already passed. Choose a later time, or leave it empty");
    }
    if (!imageId) throw new HttpError(400, "Add an image for the event");
    await assertImage(imageId);
    await assertImages(photoIds);

    const event = await Event.create({
      ...data,
      registrationDeadline: registrationDeadline ?? data.eventDate,
      image: imageId,
      photos: photoIds,
      // Ticketed events sell tickets; they do not ask registration questions.
      ticketed,
      ticketTypes: ticketed ? toTicketTypes(ticketTypes) : [],
      fields: ticketed ? [] : toFields(fields),
      club: club._id,
      seatsLeft: data.capacity,
    });
    await notifySafely(othersThan(club.members, req.user), {
      type: "new_event",
      title: `New event from ${club.name}: ${event.title}`,
      body: ticketed
        ? `${formatWhen(event.eventDate)} at ${event.venue}. Tickets from ${lkr(fromPrice(ticketTypes))}.`
        : `${formatWhen(event.eventDate)} at ${event.venue}. Registration closes ${formatWhen(event.registrationDeadline)}.`,
      link: `/events/${event._id}`,
    });
    res.status(201).json(eventDto(await withClub(event._id)));
  })
);

router.put(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertRunsClub(req.user, await findClubOr404(String(event.club)));
    assertNotCancelled(event);

    const { clubId, imageId, fields, registrationDeadline, endDate, photoIds, ticketed, ticketTypes, ...data } = parse(
      eventSchema,
      req.body
    );
    const targetClub = await findClubOr404(clubId);
    assertRunsClub(req.user, targetClub);
    if (String(targetClub._id) !== String(event.club)) assertRunsEvents(targetClub);

    const registered = event.capacity - event.seatsLeft;
    if (data.capacity < registered) {
      throw new HttpError(
        400,
        event.ticketed
          ? `Maximum people cannot be lower than the ${registered} places already taken`
          : "Maximum registrations cannot be lower than the number of people already registered"
      );
    }
    if (registered > 0 && ticketed !== Boolean(event.ticketed)) {
      throw new HttpError(
        400,
        event.ticketed
          ? "Tickets have already been sold, so this event keeps selling tickets"
          : "People have already registered for free, so this event cannot start selling tickets"
      );
    }

    const taken = ticketed ? await takenByType(event._id) : new Map();
    for (const type of ticketed ? ticketTypes : []) {
      const n = (type.id && taken.get(String(type.id))) || 0;
      if (type.limit && type.limit < n) {
        throw new HttpError(400, `${n} ${type.title} tickets are already sold, so its limit cannot be lower than ${n}`);
      }
    }

    const oldImage = event.image;
    const changes = {
      ...data,
      ...(endDate ? { endDate } : {}),
      registrationDeadline: registrationDeadline ?? data.eventDate,
      photos: photoIds,
      ticketed,
      ticketTypes: ticketed ? toTicketTypes(ticketTypes, taken) : [],
      fields: ticketed ? [] : toFields(fields),
      club: targetClub._id,
    };
    if (imageId && String(imageId) !== String(oldImage)) {
      await assertImage(imageId);
      changes.image = imageId;
    }
    const kept = new Set(photoIds.map(String));
    const oldPhotos = (event.photos ?? []).map(String);
    await assertImages(photoIds.filter((id) => !oldPhotos.includes(String(id))));

    // Shift seatsLeft atomically, so registrations made while this runs are not overwritten.
    const change = data.capacity - event.capacity;
    const updated = await Event.findOneAndUpdate(
      { _id: event._id, capacity: event.capacity, seatsLeft: { $gte: -change } },
      { $set: changes, $inc: { seatsLeft: change }, ...(endDate ? {} : { $unset: { endDate: 1 } }) }
    );
    if (!updated) throw new HttpError(409, "This event just changed. Please try again");
    await deleteImages([changes.image && oldImage, ...oldPhotos.filter((id) => !kept.has(id))]);

    // Tell the people who registered when the time or place moves.
    const moved = [];
    if (data.eventDate.getTime() !== event.eventDate.getTime()) moved.push(`New date and time: ${formatWhen(data.eventDate)}.`);
    else if (endDate && event.endDate && endDate.getTime() !== event.endDate.getTime()) {
      moved.push(`It now ends at ${formatWhen(endDate)}.`);
    }
    if (data.venue !== event.venue) moved.push(`New venue: ${data.venue}.`);
    if (moved.length > 0) {
      await notifySafely(othersThan(await registeredUsers(event._id), req.user), {
        type: "event_changed",
        title: `${data.title} has changed`,
        body: moved.join(" "),
        link: `/events/${event._id}`,
      });
    }
    res.json(eventDto(await withClub(event._id)));
  })
);

// Close registration now, or extend / move the closing time.
router.put(
  "/:id/registration",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertRunsClub(req.user, await findClubOr404(String(event.club)));
    assertNotCancelled(event);
    const { closeNow, registrationDeadline } = parse(registrationWindowSchema, req.body);

    const now = Date.now();
    if (event.eventDate.getTime() <= now) throw new HttpError(400, "This event has already started");
    if (!closeNow && event.seatsLeft <= 0) {
      throw new HttpError(400, "This event is full, so registration stays closed. Raise the maximum registrations to open more places");
    }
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

    // Club members who have not registered yet hear that they have more time.
    if (!closeNow && deadline > new Date(registrationDeadlineOf(event)) && event.seatsLeft > 0) {
      const club = await Club.findById(event.club, { name: 1, members: 1 }).lean();
      const registered = new Set((await registeredUsers(event._id)).map(String));
      await notifySafely(
        othersThan(club?.members ?? [], req.user).filter((id) => !registered.has(String(id))),
        {
          type: "registration_extended",
          title: `More time to register for ${event.title}`,
          body: `Registration is now open until ${formatWhen(deadline)}.`,
          link: `/events/${event._id}`,
        }
      );
    }
    res.json(eventDto(await withClub(event._id)));
  })
);

// Feature an event in the home page Spotlight. Each club can feature one event at a time.
router.put(
  "/:id/feature",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertRunsClub(req.user, await findClubOr404(String(event.club)));
    const { featured } = parse(featureSchema, req.body);
    if (featured) {
      assertNotCancelled(event);
      if (event.eventDate.getTime() <= Date.now()) throw new HttpError(400, "Only upcoming events can be featured");
      await Event.updateMany({ club: event.club, featured: true, _id: { $ne: event._id } }, { $set: { featured: false } });
    }
    await Event.updateOne({ _id: event._id }, { $set: { featured } });
    res.json(eventDto(await withClub(event._id)));
  })
);

// Show a started event to students as "Happening now" ({ live: true }), or stop showing it.
// Only the club's own admins decide this, and only while the event is on.
router.put(
  "/:id/live",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    assertRunsClub(req.user, await findClubOr404(String(event.club)));
    assertNotCancelled(event);
    const { live } = parse(liveSchema, req.body);
    if (live) {
      if (event.eventDate.getTime() > Date.now()) throw new HttpError(400, "You can show it as happening once it has started");
      if (!inLiveWindow(event)) throw new HttpError(400, "This event has already ended");
    }
    const wasLive = Boolean(event.liveApprovedAt);
    await Event.updateOne(
      { _id: event._id },
      live
        ? { $set: { liveApprovedAt: event.liveApprovedAt ?? new Date(), liveApprovedBy: event.liveApprovedBy ?? req.user._id } }
        : { $unset: { liveApprovedAt: 1, liveApprovedBy: 1 } }
    );
    // The request to approve is answered for every admin of the club.
    await Notification.updateMany({ key: new RegExp(`^live:${event._id}:`) }, { $set: { read: true } });
    if (live && !wasLive) {
      await notifySafely(othersThan(await registeredUsers(event._id), req.user), {
        type: "event_live",
        title: `${event.title} is happening now`,
        body: `At ${event.venue} until ${formatWhen(endOf(event))}. Head over!`,
        link: `/events/${event._id}`,
      });
    }
    res.json(eventDto(await withClub(event._id)));
  })
);

// Call the event off. It stays on the site marked "Cancelled", and everyone registered is told why.
router.put(
  "/:id/cancel",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    const club = await findClubOr404(String(event.club));
    assertRunsClub(req.user, club);
    const { reason } = parse(cancelEventSchema, req.body);
    if (event.cancelled) throw new HttpError(400, "This event is already cancelled");
    if (event.eventDate.getTime() <= Date.now()) throw new HttpError(400, "This event has already started");

    await Event.updateOne({ _id: event._id }, { $set: { cancelled: true, cancelReason: reason, featured: false } });
    await notifySafely(othersThan(await registeredUsers(event._id), req.user), {
      type: "event_cancelled",
      title: `${event.title} was cancelled`,
      body: `${club.name} cancelled the event planned for ${formatWhen(event.eventDate)}.${reason ? ` Reason: ${reason}` : ""}${
        event.ticketed ? ` Contact ${club.name} about a refund for your tickets.` : ""
      }`,
      link: `/events/${event._id}`,
    });
    res.json(eventDto(await withClub(event._id)));
  })
);

// Move the event to a later date. Registrations are kept, and everyone registered is told the new time.
router.put(
  "/:id/postpone",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    const club = await findClubOr404(String(event.club));
    assertRunsClub(req.user, club);
    assertNotCancelled(event);
    const { eventDate, endDate, registrationDeadline, reason } = parse(postponeEventSchema, req.body);
    const now = Date.now();
    if (event.eventDate.getTime() <= now) throw new HttpError(400, "This event has already started");
    if (eventDate.getTime() <= event.eventDate.getTime()) {
      throw new HttpError(400, `Choose a date after the current one (${formatWhen(event.eventDate)})`);
    }
    if (registrationDeadline && registrationDeadline.getTime() <= now) {
      throw new HttpError(400, "The registration closing time has already passed. Choose a later time, or leave it empty");
    }

    // Without a new closing time, keep the old one if it is still ahead; otherwise stay open until the event.
    const oldDeadline = new Date(registrationDeadlineOf(event));
    const deadline =
      registrationDeadline ?? (oldDeadline.getTime() > now && oldDeadline < event.eventDate ? oldDeadline : eventDate);

    await Event.updateOne(
      { _id: event._id },
      {
        $set: {
          eventDate,
          // Without a new end time it keeps the same length.
          ...(endDate || event.endDate
            ? { endDate: endDate ?? new Date(eventDate.getTime() + (event.endDate - event.eventDate)) }
            : {}),
          registrationDeadline: deadline,
          postponedFrom: event.postponedFrom ?? event.eventDate,
          postponeReason: reason,
        },
      }
    );
    await notifySafely(othersThan(await registeredUsers(event._id), req.user), {
      type: "event_postponed",
      title: `${event.title} was postponed`,
      body: `New date and time: ${formatWhen(eventDate)}. Your registration is kept.${reason ? ` Reason: ${reason}` : ""}`,
      link: `/events/${event._id}`,
    });
    res.json(eventDto(await withClub(event._id)));
  })
);

router.delete(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    const club = await findClubOr404(String(event.club));
    assertCanManage(req.user, club);
    if (event.eventDate.getTime() > Date.now() && !event.cancelled) {
      await notifySafely(othersThan(await registeredUsers(event._id), req.user), {
        type: "event_cancelled",
        title: `${event.title} was cancelled`,
        body:
          req.user.role === "SUPER_ADMIN"
            ? `The event planned for ${formatWhen(event.eventDate)} was removed by a CampusHub admin.`
            : `${club.name} cancelled the event planned for ${formatWhen(event.eventDate)}.`,
        link: `/clubs/${club._id}`,
      });
    }
    await Registration.deleteMany({ event: event._id });
    await Ticket.deleteMany({ event: event._id });
    await Order.deleteMany({ event: event._id });
    await event.deleteOne();
    await deleteImages([event.image, ...(event.photos ?? [])]);
    // Gallery photos from this event stay in the club gallery, just without the event link.
    await Club.updateOne(
      { _id: event.club },
      { $unset: { "gallery.$[photo].event": "" } },
      { arrayFilters: [{ "photo.event": event._id }] }
    );
    // Albums that mentioned it keep their photos too.
    await Album.updateMany({ event: event._id }, { $unset: { event: "" } });
    res.status(204).end();
  })
);

router.post(
  "/:id/register",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user.role === "SUPER_ADMIN") throw new HttpError(403, "Super admin accounts do not register for events");
    const event = await findEventOr404(req.params.id);
    if (event.cancelled) throw new HttpError(400, "This event was cancelled");
    if (event.ticketed) throw new HttpError(400, "This event sells tickets. Buy a ticket to go");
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
    const body = parse(answersSchema, req.body);
    const studentId = req.user.studentId || body.studentId;
    if (!studentId) throw new HttpError(400, "Student ID is required");
    if (!req.user.studentId && (await User.exists({ studentId, _id: { $ne: req.user._id } }))) {
      throw new HttpError(409, "That student ID is already registered");
    }
    const { answers } = body;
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
    await notifySafely([req.user._id], {
      type: "registered",
      title: `You're registered for ${event.title}`,
      body: `${formatWhen(event.eventDate)} at ${event.venue}.`,
      link: `/events/${event._id}`,
    });
    if (taken.seatsLeft === 1) {
      const club = await Club.findById(event.club, { admins: 1 }).lean();
      await notifySafely(club?.admins ?? [], {
        type: "event_full",
        title: `${event.title} is full`,
        body: `All ${event.capacity} places are taken, so registration closed by itself. Raise the maximum registrations if you have room.`,
        link: `/manage/events/${event._id}/registrations`,
      });
    }
    // An older account without a student ID keeps the one it just gave.
    if (!req.user.studentId) {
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
    if (event.ticketed) {
      throw new HttpError(400, "Tickets cannot be returned here. Contact the club if you can no longer go");
    }
    const removed = await Registration.findOneAndDelete({ event: event._id, user: req.user._id });
    if (!removed) throw new HttpError(404, "You are not registered for this event");
    await Event.updateOne({ _id: event._id }, { $inc: { seatsLeft: 1 } });
    res.status(204).end();
  })
);

export default router;
