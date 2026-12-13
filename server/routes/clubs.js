import { Router } from "express";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import User from "../models/User.js";
import { assertCanManage, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { clubSchema, clubUpdateSchema, galleryItemSchema, isObjectId, parse } from "../validate.js";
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
  const club = await Club.findById(id).populate("admin", "name").lean();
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
    const clubs = await Club.find({}, { gallery: 0 }).sort({ name: 1 }).populate("admin", "name").lean();
    res.json(clubs.map((c) => clubDto(c, req.user)));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Club not found");
    res.json(await clubDetail(req.params.id, req.user));
  })
);

router.post(
  "/",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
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
      admin: req.user._id,
      members: [req.user._id],
    });
    if (req.user.role === "CLUB_ADMIN") {
      const superAdmins = await User.find({ role: "SUPER_ADMIN" }, { _id: 1 }).lean();
      await notifySafely(
        superAdmins.map((u) => u._id),
        {
          type: "club_created",
          title: `New club: ${club.name}`,
          body: `${req.user.name} created this club.`,
          link: `/clubs/${club._id}`,
        }
      );
    }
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
