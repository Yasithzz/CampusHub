import express, { Router } from "express";
import bcrypt from "bcryptjs";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Image from "../models/Image.js";
import Notification from "../models/Notification.js";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import { assertCanManage, requireAuth, requireRole, signToken } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import {
  changePasswordSchema,
  isObjectId,
  notificationSettingsSchema,
  parse,
  profileSchema,
} from "../validate.js";
import { LIVE_HOURS, accountDto, clubDto, eventDto, inLiveWindow, notificationDto } from "../serialize.js";
import { notifySafely } from "../notify.js";
import { formatWhen } from "../dates.js";
import { MAX_IMAGE_BYTES, deleteImages, sniffImageType } from "../images.js";

const router = Router();

router.get("/", requireAuth, (req, res) => res.json(accountDto(req.user)));

async function assertPassword(user, password, message) {
  if (!password || !(await bcrypt.compare(password, user.password))) throw new HttpError(400, message);
}

// Name, email and student ID.
router.put(
  "/profile",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { name, email, studentId, currentPassword } = parse(profileSchema, req.body);
    const user = req.user;
    const emailChanged = email !== user.email;

    if (emailChanged) {
      await assertPassword(user, currentPassword, "Enter your current password to change your email");
      if (await User.exists({ email, _id: { $ne: user._id } })) {
        throw new HttpError(409, "That email is already registered");
      }
    }
    if (!studentId && (user.role === "STUDENT" || user.studentId)) {
      throw new HttpError(400, "Student ID is required");
    }
    if (studentId && studentId !== user.studentId && (await User.exists({ studentId, _id: { $ne: user._id } }))) {
      throw new HttpError(409, "That student ID is already registered");
    }

    const oldEmail = user.email;
    user.name = name;
    user.email = email;
    if (studentId) user.studentId = studentId;
    await user.save();
    if (emailChanged) {
      await notifySafely([user._id], {
        type: "security",
        title: "Your email was changed",
        body: `Your account email changed from ${oldEmail} to ${email}. If this was not you, change your password now.`,
        link: "/settings",
      });
    }
    res.json(accountDto(user));
  })
);

// Profile picture: send the image bytes as the request body. Every role can set one.
router.put(
  "/avatar",
  requireAuth,
  express.raw({ type: () => true, limit: MAX_IMAGE_BYTES }),
  asyncHandler(async (req, res) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length === 0) throw new HttpError(400, "Choose a picture to upload");
    const contentType = sniffImageType(buf);
    if (!contentType) throw new HttpError(400, "Only JPG, PNG or WebP images are allowed");
    const image = await Image.create({ data: buf, contentType, size: buf.length, owner: req.user._id });
    const old = req.user.avatar;
    req.user.avatar = image._id;
    await req.user.save();
    await deleteImages([old]);
    res.json(accountDto(req.user));
  })
);

router.delete(
  "/avatar",
  requireAuth,
  asyncHandler(async (req, res) => {
    const old = req.user.avatar;
    req.user.avatar = undefined;
    await req.user.save();
    await deleteImages([old]);
    res.json(accountDto(req.user));
  })
);

router.put(
  "/password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
    const user = req.user;
    await assertPassword(user, currentPassword, "Your current password is not correct");
    if (await bcrypt.compare(newPassword, user.password)) {
      throw new HttpError(400, "Choose a new password that is different from the current one");
    }
    user.password = await bcrypt.hash(newPassword, 10);
    // Logs out every other device that still holds an old token.
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();
    await notifySafely([user._id], {
      type: "security",
      title: "Your password was changed",
      body: "You were logged out on your other devices. If this was not you, contact a CampusHub admin.",
      link: "/settings",
    });
    res.json({ token: signToken(user), user: accountDto(user) });
  })
);

router.put(
  "/notification-settings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const settings = parse(notificationSettingsSchema, req.body);
    for (const [key, on] of Object.entries(settings)) req.user.notificationSettings[key] = on;
    await req.user.save();
    res.json(accountDto(req.user));
  })
);

/** Adds a one-off reminder for each of the user's events starting in the next 24 hours. */
async function addReminders(user) {
  if (user.notificationSettings?.reminders === false) return;
  const now = new Date();
  const soon = new Date(now.getTime() + 24 * 3600 * 1000);
  const registrations = await Registration.find({ user: user._id }, { event: 1 }).lean();
  if (registrations.length === 0) return;
  const events = await Event.find(
    { _id: { $in: registrations.map((r) => r.event) }, eventDate: { $gt: now, $lte: soon }, cancelled: { $ne: true } },
    { title: 1, eventDate: 1, venue: 1 }
  ).lean();
  for (const event of events) {
    // The date is part of the key, so a postponed event gets a new reminder.
    await Notification.updateOne(
      { user: user._id, key: `reminder:${event._id}:${event.eventDate.getTime()}` },
      {
        $setOnInsert: {
          type: "reminder",
          title: `Reminder: ${event.title} is coming up`,
          body: `${formatWhen(event.eventDate)} at ${event.venue}.`,
          link: `/events/${event._id}`,
          read: false,
        },
      },
      { upsert: true }
    ).catch((err) => {
      if (err.code !== 11000) throw err; // another request made it at the same moment
    });
  }
}

/** Asks a club admin, once per event, to approve showing a started event as "Happening now". */
async function addLiveRequests(user) {
  if (user.notificationSettings?.clubActivity === false) return;
  const clubs = await Club.find({ admins: user._id }, { _id: 1 }).lean();
  if (clubs.length === 0) return;
  const now = Date.now();
  const events = await Event.find(
    {
      club: { $in: clubs.map((c) => c._id) },
      eventDate: { $lte: new Date(now) },
      $or: [{ endDate: { $gt: new Date(now) } }, { endDate: null, eventDate: { $gt: new Date(now - LIVE_HOURS * 3600000) } }],
      cancelled: { $ne: true },
      liveApprovedAt: { $exists: false },
    },
    { title: 1, eventDate: 1, endDate: 1, cancelled: 1 }
  ).lean();
  for (const event of events.filter((e) => inLiveWindow(e, now))) {
    await Notification.updateOne(
      { user: user._id, key: `live:${event._id}:${event.eventDate.getTime()}` },
      {
        $setOnInsert: {
          type: "live_request",
          title: `${event.title} has started`,
          body: "Approve it to show students it's happening now.",
          link: `/events/${event._id}`,
          read: false,
        },
      },
      { upsert: true }
    ).catch((err) => {
      if (err.code !== 11000) throw err;
    });
  }
}

router.get(
  "/notifications",
  requireAuth,
  asyncHandler(async (req, res) => {
    await addReminders(req.user);
    await addLiveRequests(req.user);
    const [list, unread] = await Promise.all([
      Notification.find({ user: req.user._id, hidden: { $ne: true } }).sort({ createdAt: -1, _id: -1 }).limit(50).lean(),
      Notification.countDocuments({ user: req.user._id, read: false, hidden: { $ne: true } }),
    ]);
    res.json({ unread, list: list.map(notificationDto) });
  })
);

// Mark some notifications read ({ ids: [...] }), or all of them when no ids are sent.
router.post(
  "/notifications/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(isObjectId).slice(0, 100) : null;
    const filter = { user: req.user._id, read: false };
    if (ids) filter._id = { $in: ids };
    await Notification.updateMany(filter, { $set: { read: true } });
    res.status(204).end();
  })
);

router.delete(
  "/notifications",
  requireAuth,
  asyncHandler(async (req, res) => {
    await Notification.deleteMany({ user: req.user._id, key: { $exists: false } });
    await Notification.updateMany({ user: req.user._id, key: { $exists: true } }, { $set: { hidden: true, read: true } });
    res.status(204).end();
  })
);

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
    const clubs = await Club.find({ members: req.user._id }, { gallery: 0 }).sort({ name: 1 }).populate("admins", "name").lean();
    res.json(clubs.map((c) => clubDto(c, req.user)));
  })
);

router.get(
  "/managed/clubs",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const filter = req.user.role === "SUPER_ADMIN" ? {} : { admins: req.user._id };
    const clubs = await Club.find(filter, { gallery: 0 }).sort({ name: 1 }).populate("admins", "name").lean();
    res.json(clubs.map((c) => clubDto(c, req.user)));
  })
);

router.get(
  "/managed/events/:id/registrations",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Event not found");
    const event = await Event.findById(req.params.id).populate("club", "name admins").lean();
    if (!event) throw new HttpError(404, "Event not found");
    assertCanManage(req.user, event.club);

    const registrations = await Registration.find({ event: event._id })
      .sort({ createdAt: 1 })
      .populate("user", "name email studentId")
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
          studentId: r.studentId || r.user.studentId || "",
          registeredAt: new Date(r.createdAt).toISOString(),
          answers: Object.fromEntries((r.answers ?? []).map((a) => [String(a.field), a.value])),
        })),
    });
  })
);

export default router;
