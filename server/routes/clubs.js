import { Router } from "express";
import Album from "../models/Album.js";
import AlbumComment from "../models/AlbumComment.js";
import AlbumLike from "../models/AlbumLike.js";
import Club from "../models/Club.js";
import Order from "../models/Order.js";
import Ticket from "../models/Ticket.js";
import Event from "../models/Event.js";
import Registration from "../models/Registration.js";
import User from "../models/User.js";
import { assertCanManage, assertRunsClub, isClubAdmin, requireAuth, requireRole } from "../auth.js";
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
  const club = await Club.findById(id).populate("admins", "name avatar").lean();
  if (!club) throw new HttpError(404, "Club not found");
  const gallery = club.gallery ?? [];
  const eventIds = [...new Set(gallery.filter((g) => g.event).map((g) => String(g.event)))];
  const events = eventIds.length ? await Event.find({ _id: { $in: eventIds } }, "title").lean() : [];
  const titles = new Map(events.map((e) => [String(e._id), e.title]));
  return {
    ...clubDto(club, user),
    albumCount: await Album.countDocuments({ club: club._id }),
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
    const clubs = await Club.find({}, { gallery: 0 }).sort({ name: 1 }).populate("admins", "name avatar").lean();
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

    const [clubs, eventCounts, registrationCounts, albumPhotoCounts] = await Promise.all([
      Club.find({}, { name: 1, coverImage: 1, logo: 1, members: 1, "gallery.createdAt": 1 }).lean(),
      Event.aggregate([
        { $match: { cancelled: { $ne: true }, ...(since ? { eventDate: { $gte: since, $lt: until } } : {}) } },
        { $group: { _id: "$club", n: { $sum: 1 } } },
      ]),
      Registration.aggregate([
        ...(since ? [{ $match: { createdAt: { $gte: since, $lt: until } } }] : []),
        { $group: { _id: "$event", n: { $sum: 1 } } },
        { $lookup: { from: "events", localField: "_id", foreignField: "_id", as: "event", pipeline: [{ $project: { club: 1 } }] } },
        { $unwind: "$event" },
        { $group: { _id: "$event.club", n: { $sum: "$n" } } },
      ]),
      Album.aggregate([
        { $unwind: "$photos" },
        ...(since ? [{ $match: { "photos.createdAt": { $gte: since, $lt: until } } }] : []),
        { $group: { _id: "$club", n: { $sum: 1 } } },
      ]),
    ]);
    const countOf = (rows) => new Map(rows.map((r) => [String(r._id), r.n]));
    const events = countOf(eventCounts);
    const registrations = countOf(registrationCounts);
    const albumPhotos = countOf(albumPhotoCounts);

    const list = clubs
      .map((club) => {
        const id = String(club._id);
        const row = {
          club: {
            id,
            name: club.name,
            coverImageId: club.coverImage ? String(club.coverImage) : null,
            logoImageId: club.logo ? String(club.logo) : null,
          },
          events: events.get(id) ?? 0,
          registrations: registrations.get(id) ?? 0,
          photos:
            (club.gallery ?? []).filter((g) => !since || (g.createdAt >= since && g.createdAt < until)).length +
            (albumPhotos.get(id) ?? 0),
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
    const { name, description, contactEmail, coverImageId, logoImageId, kind } = parse(clubSchema, req.body);
    const nameLower = name.toLowerCase();
    await assertNameFree(nameLower);
    await assertImage(coverImageId);
    if (logoImageId) await assertImage(logoImageId);
    const club = await Club.create({
      name,
      nameLower,
      description,
      contactEmail,
      coverImage: coverImageId,
      logo: logoImageId || undefined,
      kind,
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
    const { name, description, contactEmail, coverImageId, logoImageId, kind, albumComments } = parse(
      clubUpdateSchema,
      req.body
    );
    const nameLower = name.toLowerCase();
    await assertNameFree(nameLower, club._id);
    if (kind === "photos" && club.kind !== "photos") {
      const upcoming = await Event.exists({ club: club._id, cancelled: { $ne: true }, eventDate: { $gt: new Date() } });
      if (upcoming) {
        throw new HttpError(400, "This club has upcoming events. Cancel or finish them before making it a photo & media club");
      }
    }

    const oldCover = club.coverImage;
    const oldLogo = club.logo;
    const changes = {
      name,
      nameLower,
      description,
      contactEmail,
      ...(kind ? { kind } : {}),
      ...(albumComments !== undefined ? { albumComments } : {}),
    };
    const update = { $set: changes };
    if (coverImageId && String(coverImageId) !== String(oldCover)) {
      await assertImage(coverImageId);
      changes.coverImage = coverImageId;
    }
    // Left out: keep the logo. null: remove it. An id: use that picture.
    const removeLogo = logoImageId === null && Boolean(oldLogo);
    if (removeLogo) update.$unset = { logo: "" };
    if (logoImageId && String(logoImageId) !== String(oldLogo)) {
      await assertImage(logoImageId);
      changes.logo = logoImageId;
    }
    await Club.updateOne({ _id: club._id }, update);
    await deleteImages([
      changes.coverImage && oldCover,
      (changes.logo || removeLogo) && oldLogo,
    ]);
    res.json(await clubDetail(club._id, req.user));
  })
);

router.post(
  "/:id/gallery",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    assertRunsClub(req.user, club);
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
      await Club.updateOne(
        { _id: club._id },
        { $addToSet: { admins: user._id, members: user._id }, $pull: { joinRequests: { user: user._id } } }
      );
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

// Super admins delete a club with everything in it: events, registrations and pictures.
router.delete(
  "/:id",
  requireRole("SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    const events = await Event.find({ club: club._id }, { image: 1, photos: 1 }).lean();
    const eventIds = events.map((e) => e._id);
    const people = [...club.admins, ...club.members];
    const albums = await Album.find({ club: club._id }, { "photos.image": 1 }).lean();
    const albumIds = albums.map((a) => a._id);

    await Registration.deleteMany({ event: { $in: eventIds } });
    await Ticket.deleteMany({ event: { $in: eventIds } });
    await Order.deleteMany({ event: { $in: eventIds } });
    await Event.deleteMany({ club: club._id });
    await AlbumLike.deleteMany({ album: { $in: albumIds } });
    await AlbumComment.deleteMany({ album: { $in: albumIds } });
    await Album.deleteMany({ club: club._id });
    // Other clubs' albums that mentioned these events keep their photos.
    if (eventIds.length) await Album.updateMany({ event: { $in: eventIds } }, { $unset: { event: "" } });
    await club.deleteOne();
    await deleteImages([
      club.coverImage,
      club.logo,
      ...club.gallery.map((g) => g.image),
      ...events.flatMap((e) => [e.image, ...(e.photos ?? [])]),
      ...albums.flatMap((a) => a.photos.map((p) => p.image)),
    ]);
    for (const adminId of club.admins) await demoteIfNoClubs(adminId);

    await notifySafely(people, {
      type: "club_closed",
      title: `${club.name} was closed`,
      body: "A super admin removed this club from CampusHub, together with its events and albums.",
      link: "/clubs",
    });
    res.status(204).end();
  })
);

// The club's members, for its admins and for super admins.
router.get(
  "/:id/members",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    assertCanManage(req.user, club);
    const [users, eventIds] = await Promise.all([
      User.find({ _id: { $in: club.members } }, { name: 1, email: 1, studentId: 1, avatar: 1, role: 1 })
        .sort({ name: 1 })
        .lean(),
      Event.find({ club: club._id }, { _id: 1 }).lean(),
    ]);
    const counts = await Registration.aggregate([
      { $match: { event: { $in: eventIds.map((e) => e._id) }, user: { $in: club.members } } },
      { $group: { _id: "$user", n: { $sum: 1 } } },
    ]);
    const registered = new Map(counts.map((c) => [String(c._id), c.n]));
    res.json(
      users.map((u) => ({
        id: String(u._id),
        name: u.name,
        email: u.email,
        studentId: u.studentId || "",
        avatarId: u.avatar ? String(u.avatar) : null,
        admin: isClubAdmin(u, club),
        registrations: registered.get(String(u._id)) ?? 0,
      }))
    );
  })
);

router.delete(
  "/:id/members/:userId",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    assertCanManage(req.user, club);
    const userId = req.params.userId;
    if (!isObjectId(userId) || !club.members.some((m) => String(m) === userId)) {
      throw new HttpError(404, "That person is not a member of this club");
    }
    if (isClubAdmin({ _id: userId }, club)) {
      throw new HttpError(400, "This person runs the club. A super admin must remove them as an admin first");
    }
    await Club.updateOne({ _id: club._id }, { $pull: { members: userId } });
    await notifySafely([userId], {
      type: "member_removed",
      title: `You were removed from ${club.name}`,
      body: "The club's admins removed you from the member list. You can join again from the club page.",
      link: `/clubs/${club._id}`,
    });
    res.status(204).end();
  })
);

// Students ask to join; one of the club's admins approves them.
router.post(
  "/:id/join",
  requireAuth,
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    if (req.user.role === "SUPER_ADMIN") throw new HttpError(400, "Super admins look after every club and do not join them");
    const me = req.user._id;
    if (club.members.some((m) => String(m) === String(me))) return res.json({ status: "member" });

    const asked = await Club.updateOne(
      { _id: club._id, members: { $ne: me }, "joinRequests.user": { $ne: me } },
      { $push: { joinRequests: { user: me, createdAt: new Date() } } }
    );
    if (asked.modifiedCount > 0) {
      await notifySafely(club.admins, {
        type: "join_request",
        title: `${req.user.name} wants to join ${club.name}`,
        body: "Approve or decline the request on the Members tab.",
        link: `/manage?club=${club._id}&tab=members`,
      });
    }
    res.status(202).json({ status: "requested" });
  })
);

// Leave the club, or take back a request that is still waiting.
router.delete(
  "/:id/join",
  requireAuth,
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    if (isClubAdmin(req.user, club)) {
      throw new HttpError(400, "You run this club. Ask a super admin to remove you as an admin first");
    }
    await Club.updateOne({ _id: club._id }, { $pull: { members: req.user._id, joinRequests: { user: req.user._id } } });
    res.status(204).end();
  })
);

// Students waiting to join. Super admins can look; the club's admins decide.
router.get(
  "/:id/requests",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const club = await findClubOr404(req.params.id);
    assertCanManage(req.user, club);
    const ids = club.joinRequests.map((r) => r.user);
    const users = new Map(
      (await User.find({ _id: { $in: ids } }, { name: 1, email: 1, studentId: 1, avatar: 1 }).lean()).map((u) => [String(u._id), u])
    );
    res.json(
      club.joinRequests
        .filter((r) => users.has(String(r.user)))
        .map((r) => {
          const u = users.get(String(r.user));
          return {
            id: String(u._id),
            name: u.name,
            email: u.email,
            studentId: u.studentId || "",
            avatarId: u.avatar ? String(u.avatar) : null,
            requestedAt: new Date(r.createdAt).toISOString(),
          };
        })
    );
  })
);

router.post(
  "/:id/requests/:userId/:decision",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const { userId, decision } = req.params;
    if (decision !== "approve" && decision !== "decline") throw new HttpError(404, "Not found");
    const club = await findClubOr404(req.params.id);
    assertRunsClub(req.user, club);
    if (!isObjectId(userId)) throw new HttpError(404, "That request was already handled");

    const approve = decision === "approve";
    const done = await Club.updateOne(
      { _id: club._id, "joinRequests.user": userId },
      { $pull: { joinRequests: { user: userId } }, ...(approve ? { $addToSet: { members: userId } } : {}) }
    );
    if (done.modifiedCount === 0) throw new HttpError(404, "That request was already handled");

    await notifySafely([userId], approve
      ? {
          type: "join_approved",
          title: `Welcome to ${club.name}!`,
          body: "Your request to join was approved. You will hear about the club's new events.",
          link: `/clubs/${club._id}`,
        }
      : {
          type: "join_declined",
          title: `Your request to join ${club.name} was declined`,
          body: "You can contact the club if you think this was a mistake.",
          link: `/clubs/${club._id}`,
        });
    res.status(204).end();
  })
);

export default router;
