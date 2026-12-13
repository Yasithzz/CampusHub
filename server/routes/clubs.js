import { Router } from "express";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import { assertCanManage, isClubAdmin, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import {
  clubAdminSchema,
  clubSchema,
  clubUpdateSchema,
  galleryItemSchema,
  isObjectId,
  parse,
  rankingPeriodSchema,
} from "../validate.js";
import { clubDto, galleryItemDto } from "../serialize.js";
import { assertImage, deleteImages } from "../images.js";
import { notifySafely } from "../notify.js";

const router = Router();
const MAX_GALLERY = 100;

export async function findClubOr404(id) {
  if (!isObjectId(id)) throw new HttpError(404, "Club not found");
  const club = await Club.findById(id);
  if (!club) throw new HttpError(404, "Club not found");
  return club;
}

/** Club with its gallery; each photo carries the title of the event it belongs to. */
async function clubDetail(id, user) {
  const club = await Club.findById(id).populate("admins", "name").lean();
  if (!club) throw new HttpError(404, "Club not found");
  const gallery = club.gallery ?? [];
  const eventIds = [...new Set(gallery.filter((g) => g.event).map((g) => String(g.event)))];
  const events = eventIds.length ? await Event.find({ _id: { $in: eventIds } }, "title").lean() : [];
  const titles = new Map(events.map((e) => [String(e._id), e.title]));
  return {
    ...clubDto(club, user),
    gallery: [...gallery].reverse().map((g) => galleryItemDto(g, titles)),
  };
}

async function assertNameFree(nameLower, exceptId) {
  const filter = exceptId ? { nameLower, _id: { $ne: exceptId } } : { nameLower };
  if (await Club.exists(filter)) throw new HttpError(409, "A club with that name already exists");
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const clubs = await Club.find({}, { gallery: 0 }).sort({ name: 1 }).populate("admins", "name").lean();
    res.json(clubs.map((c) => clubDto(c, req.user)));
  })
);

// Points clubs earn in the rankings.
export const POINTS = { event: 10, registration: 2, photo: 1, member: 1 };

/** The first moment of the current month in Sri Lanka time (UTC+5:30), and of the next one. */
function monthBounds(now = new Date()) {
  const offset = 330 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset;
  const end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - offset;
  return [new Date(start), new Date(end)];
}

// Clubs ranked by points: events held, registrations they drew, gallery photos and members.
router.get(
  "/rankings",
  asyncHandler(async (req, res) => {
    const period = rankingPeriodSchema.parse(req.query.period);
    const [since, until] = period === "month" ? monthBounds() : [null, null];

    const [clubs, eventCounts, registrationCounts] = await Promise.all([
      Club.find({}, { name: 1, coverImage: 1, members: 1, "gallery.createdAt": 1 }).lean(),
      Event.aggregate([
        ...(since ? [{ $match: { eventDate: { $gte: since, $lt: until } } }] : []),
        { $group: { _id: "$club", n: { $sum: 1 } } },
      ]),
      Registration.aggregate([
        ...(since ? [{ $match: { createdAt: { $gte: since, $lt: until } } }] : []),
        { $group: { _id: "$event", n: { $sum: 1 } } },
        { $lookup: { from: "events", localField: "_id", foreignField: "_id", as: "event", pipeline: [{ $project: { club: 1 } }] } },
        { $unwind: "$event" },
        { $group: { _id: "$event.club", n: { $sum: "$n" } } },
      ]),
    ]);
    const countOf = (rows) => new Map(rows.map((r) => [String(r._id), r.n]));
    const events = countOf(eventCounts);
    const registrations = countOf(registrationCounts);

    const list = clubs
      .map((club) => {
        const id = String(club._id);
        const row = {
          club: { id, name: club.name, coverImageId: club.coverImage ? String(club.coverImage) : null },
          events: events.get(id) ?? 0,
          registrations: registrations.get(id) ?? 0,
          photos: (club.gallery ?? []).filter((g) => !since || (g.createdAt >= since && g.createdAt < until)).length,
          members: club.members.length,
        };
        row.points =
          row.events * POINTS.event +
          row.registrations * POINTS.registration +
          row.photos * POINTS.photo +
          row.members * POINTS.member;
        return row;
      })
      .sort((a, b) => b.points - a.points || b.members - a.members || a.club.name.localeCompare(b.club.name));
    list.forEach((row, i) => {
      // Clubs with the same points share a place.
      row.rank = i > 0 && list[i - 1].points === row.points ? list[i - 1].rank : i + 1;
    });

    res.json({ period, since: since?.toISOString() ?? null, points: POINTS, list });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Club not found");
    res.json(await clubDetail(req.params.id, req.user));
  })
);

// Only super admins create clubs; they then choose the club's admins.
router.post(
  "/",
  requireRole("SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const { name, description, contactEmail, coverImageId } = parse(clubSchema, req.body);
    const nameLower = name.toLowerCase();
    await assertNameFree(nameLower);
    await assertImage(coverImageId);
    const club = await Club.create({
      name,
      nameLower,
      description,
      contactEmail,
      coverImage: coverImageId,
      admins: [],
      members: [],
    });
    res.status(201).json(await clubDetail(club._id, req.user));
  })
);

router.put(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    assertCanManage(req.user, club);
    const { name, description, contactEmail, coverImageId } = parse(clubUpdateSchema, req.body);
    const nameLower = name.toLowerCase();
    await assertNameFree(nameLower, club._id);

    const oldCover = club.coverImage;
    const changes = { name, nameLower, description, contactEmail };
    if (coverImageId && String(coverImageId) !== String(oldCover)) {
      await assertImage(coverImageId);
      changes.coverImage = coverImageId;
    }
    await Club.updateOne({ _id: club._id }, { $set: changes });
    if (changes.coverImage && oldCover) await deleteImages([oldCover]);
    res.json(await clubDetail(club._id, req.user));
  })
);

router.post(
  "/:id/gallery",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    assertCanManage(req.user, club);
    const { imageId, caption, eventId } = parse(galleryItemSchema, req.body);
    await assertImage(imageId);
    if (eventId && !(await Event.exists({ _id: eventId, club: club._id }))) {
      throw new HttpError(400, "That event does not belong to this club");
    }
    const updated = await Club.updateOne(
      { _id: club._id, [`gallery.${MAX_GALLERY - 1}`]: { $exists: false } },
      { $push: { gallery: { image: imageId, caption, event: eventId } } }
    );
    if (updated.modifiedCount === 0) {
      throw new HttpError(400, `A gallery can hold up to ${MAX_GALLERY} photos. Remove some first`);
    }
    res.status(201).json(await clubDetail(club._id, req.user));
  })
);

router.delete(
  "/:id/gallery/:itemId",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    assertCanManage(req.user, club);
    const item = isObjectId(req.params.itemId) ? club.gallery.id(req.params.itemId) : null;
    if (!item) throw new HttpError(404, "Photo not found");
    await Club.updateOne({ _id: club._id }, { $pull: { gallery: { _id: item._id } } });
    await deleteImages([item.image]);
    res.status(204).end();
  })
);

// Super admins choose who runs each club.
router.post(
  "/:id/admins",
  requireRole("SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    const { userId } = parse(clubAdminSchema, req.body);
    const user = await User.findById(userId);
    if (!user) throw new HttpError(404, "User not found");
    if (user.role === "SUPER_ADMIN") throw new HttpError(400, "Super admins already manage every club");

    if (!isClubAdmin(user, club)) {
      // Admins are members too, so the club shows up in their My space.
      await Club.updateOne({ _id: club._id }, { $addToSet: { admins: user._id, members: user._id } });
      if (user.role === "STUDENT") await User.updateOne({ _id: user._id }, { $set: { role: "CLUB_ADMIN" } });
      await notifySafely([user._id], {
        type: "club_admin",
        title: `You are now an admin of ${club.name}`,
        body: "You can add events, edit the club page and build its gallery from the Manage page.",
        link: `/manage?club=${club._id}`,
      });
    }
    res.json(await clubDetail(club._id, req.user));
  })
);

router.delete(
  "/:id/admins/:userId",
  requireRole("SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    const userId = req.params.userId;
    if (!isObjectId(userId) || !isClubAdmin({ _id: userId }, club)) {
      throw new HttpError(404, "That person is not an admin of this club");
    }
    await Club.updateOne({ _id: club._id }, { $pull: { admins: userId } });
    await demoteIfNoClubs(userId);
    await notifySafely([userId], {
      type: "club_admin",
      title: `You are no longer an admin of ${club.name}`,
      body: "A super admin removed you as a club admin. You are still a member of the club.",
      link: `/clubs/${club._id}`,
    });
    res.json(await clubDetail(club._id, req.user));
  })
);

/** A club admin who no longer runs any club goes back to being a student. */
export async function demoteIfNoClubs(userId) {
  if (!(await Club.exists({ admins: userId }))) {
    await User.updateOne({ _id: userId, role: "CLUB_ADMIN" }, { $set: { role: "STUDENT" } });
  }
}

router.post(
  "/:id/join",
  requireAuth,
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    await Club.updateOne({ _id: club._id }, { $addToSet: { members: req.user._id } });
    res.status(204).end();
  })
);

router.delete(
  "/:id/join",
  requireAuth,
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    await Club.updateOne({ _id: club._id }, { $pull: { members: req.user._id } });
    res.status(204).end();
  })
);

export default router;
