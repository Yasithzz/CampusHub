import { Router } from "express";
import Album from "../models/Album.js";
import Event from "../models/Event.js";
import { assertCanManage, assertRunsClub, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { albumPhotosSchema, albumSchema, albumUpdateSchema, isObjectId, parse } from "../validate.js";
import { albumDto, albumSummaryDto } from "../serialize.js";
import { assertImage, deleteImages } from "../images.js";
import { findClubOr404 } from "./clubs.js";
import { notifySafely } from "../notify.js";

// Photo albums, posted by photo & media clubs like posts on a page.
const router = Router();
export const MAX_ALBUM_PHOTOS = 200;

const populated = (query) =>
  query.populate("club", "name logo").populate({ path: "event", select: "title eventDate club", populate: { path: "club", select: "name" } });

async function findAlbumOr404(id) {
  if (!isObjectId(id)) throw new HttpError(404, "Album not found");
  const album = await Album.findById(id);
  if (!album) throw new HttpError(404, "Album not found");
  return album;
}

async function assertEventExists(eventId) {
  if (eventId && !(await Event.exists({ _id: eventId }))) throw new HttpError(400, "That event no longer exists");
}

async function assertImages(photos) {
  for (const p of photos) await assertImage(p.imageId);
}

const toPhotos = (photos) => photos.map((p) => ({ image: p.imageId, caption: p.caption }));

const loadAlbum = async (id) => albumDto(await populated(Album.findById(id)).lean());

// Albums of a club, or the albums that mention an event; newest first.
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = {};
    for (const [param, field] of [["clubId", "club"], ["eventId", "event"]]) {
      if (req.query[param] === undefined) continue;
      const id = String(req.query[param]);
      if (!isObjectId(id)) return res.json([]);
      filter[field] = id;
    }
    const limit = Math.min(Math.max(Number(req.query.limit) || 60, 1), 100);
    const albums = await populated(Album.find(filter).sort({ createdAt: -1 }).limit(limit)).lean();
    res.json(albums.map(albumSummaryDto));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Album not found");
    const album = await populated(Album.findById(req.params.id)).lean();
    if (!album) throw new HttpError(404, "Album not found");
    res.json(albumDto(album));
  })
);

router.post(
  "/",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const { clubId, title, description, eventId, photos } = parse(albumSchema, req.body);
    const club = await findClubOr404(clubId);
    assertRunsClub(req.user, club);
    if (club.kind !== "photos") throw new HttpError(400, "Only photo & media clubs post albums. Use the club gallery instead");
    await assertEventExists(eventId);
    await assertImages(photos);

    const album = await Album.create({
      club: club._id,
      title,
      description,
      event: eventId,
      photos: toPhotos(photos),
      createdBy: req.user._id,
    });
    const others = club.members.filter((id) => String(id) !== String(req.user._id));
    await notifySafely(others, {
      type: "new_album",
      title: `New album from ${club.name}: ${album.title}`,
      body: `${photos.length} photo${photos.length === 1 ? "" : "s"} to look through.`,
      link: `/albums/${album._id}`,
    });
    res.status(201).json(await loadAlbum(album._id));
  })
);

router.put(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    assertRunsClub(req.user, await findClubOr404(String(album.club)));
    const { title, description, eventId, coverPhotoId } = parse(albumUpdateSchema, req.body);
    await assertEventExists(eventId);
    if (coverPhotoId && !album.photos.id(coverPhotoId)) throw new HttpError(400, "That photo is not in this album");

    const update = { $set: { title, description } };
    // Left out: keep the event. null: remove it.
    if (eventId) update.$set.event = eventId;
    else if (eventId === null) update.$unset = { event: "" };
    if (coverPhotoId) update.$set.cover = coverPhotoId;
    await Album.updateOne({ _id: album._id }, update);
    res.json(await loadAlbum(album._id));
  })
);

router.post(
  "/:id/photos",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    assertRunsClub(req.user, await findClubOr404(String(album.club)));
    const { photos } = parse(albumPhotosSchema, req.body);
    await assertImages(photos);
    const room = MAX_ALBUM_PHOTOS - photos.length;
    const updated = await Album.updateOne(
      // Only while the photos still fit.
      { _id: album._id, [`photos.${room}`]: { $exists: false } },
      { $push: { photos: { $each: toPhotos(photos) } } }
    );
    if (updated.modifiedCount === 0) {
      await deleteImages(photos.map((p) => p.imageId));
      throw new HttpError(400, `An album can hold up to ${MAX_ALBUM_PHOTOS} photos. Start a new album`);
    }
    res.status(201).json(await loadAlbum(album._id));
  })
);

router.delete(
  "/:id/photos/:photoId",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    assertCanManage(req.user, await findClubOr404(String(album.club)));
    const photo = isObjectId(req.params.photoId) ? album.photos.id(req.params.photoId) : null;
    if (!photo) throw new HttpError(404, "Photo not found");
    if (album.photos.length === 1) throw new HttpError(400, "An album needs at least one photo. Delete the album instead");
    const update = { $pull: { photos: { _id: photo._id } } };
    if (String(album.cover) === String(photo._id)) update.$unset = { cover: "" };
    await Album.updateOne({ _id: album._id }, update);
    await deleteImages([photo.image]);
    res.json(await loadAlbum(album._id));
  })
);

router.delete(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    assertCanManage(req.user, await findClubOr404(String(album.club)));
    await album.deleteOne();
    await deleteImages(album.photos.map((p) => p.image));
    res.status(204).end();
  })
);

export default router;
