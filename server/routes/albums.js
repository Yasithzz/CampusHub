import { Router } from "express";
import Album from "../models/Album.js";
import AlbumComment from "../models/AlbumComment.js";
import AlbumLike from "../models/AlbumLike.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import { assertCanManage, assertRunsClub, isClubAdmin, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { albumCommentSchema, albumPhotosSchema, albumSchema, albumUpdateSchema, isObjectId, parse } from "../validate.js";
import { albumCommentDto, albumDto, albumSummaryDto } from "../serialize.js";
import { assertImage, deleteImages } from "../images.js";
import { findClubOr404 } from "./clubs.js";
import { notifySafely } from "../notify.js";

// Photo albums, posted by photo & media clubs like posts on a page.
const router = Router();
export const MAX_ALBUM_PHOTOS = 200;
// Slows down anyone posting comments in a burst.
export const COMMENTS_PER_MINUTE = 5;
// An album page shows the latest comments, up to this many.
const COMMENTS_SHOWN = 200;

const populated = (query) =>
  query.populate("club", "name logo albumComments").populate({ path: "event", select: "title eventDate club", populate: { path: "club", select: "name" } });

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

/** The full album, plus whether the current user likes it. */
async function loadAlbum(id, user) {
  const album = await populated(Album.findById(id)).lean();
  if (!album) throw new HttpError(404, "Album not found");
  const liked = user ? Boolean(await AlbumLike.exists({ album: album._id, user: user._id })) : false;
  return { ...albumDto(album), liked };
}

/** The author, the club's admins and super admins may delete a comment. */
const canDeleteComment = (user, comment, club) =>
  Boolean(user) &&
  (user.role === "SUPER_ADMIN" ||
    isClubAdmin(user, club) ||
    String(comment.user?._id ?? comment.user) === String(user._id));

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
    res.json(await loadAlbum(req.params.id, req.user));
  })
);

// Likes: one per person. Liking twice, or taking back a like you never gave, changes nothing.
router.put(
  "/:id/like",
  requireAuth,
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    try {
      await AlbumLike.create({ album: album._id, user: req.user._id });
      await Album.updateOne({ _id: album._id }, { $inc: { likeCount: 1 } });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
    const { likeCount } = await Album.findById(album._id, { likeCount: 1 }).lean();
    res.json({ liked: true, likeCount: likeCount ?? 0 });
  })
);

router.delete(
  "/:id/like",
  requireAuth,
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    const { deletedCount } = await AlbumLike.deleteOne({ album: album._id, user: req.user._id });
    if (deletedCount) await Album.updateOne({ _id: album._id, likeCount: { $gt: 0 } }, { $inc: { likeCount: -1 } });
    const { likeCount } = await Album.findById(album._id, { likeCount: 1 }).lean();
    res.json({ liked: false, likeCount: likeCount ?? 0 });
  })
);

// Comments, oldest first, so they read like a conversation.
router.get(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    const club = await Club.findById(album.club, { admins: 1 }).lean();
    const latest = await AlbumComment.find({ album: album._id })
      .sort({ createdAt: -1 })
      .limit(COMMENTS_SHOWN)
      .populate("user", "name avatar")
      .lean();
    res.json(latest.reverse().map((c) => albumCommentDto(c, canDeleteComment(req.user, c, club ?? {}))));
  })
);

router.post(
  "/:id/comments",
  requireAuth,
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    const club = await findClubOr404(String(album.club));
    if (club.albumComments === false) throw new HttpError(403, "This club has turned off comments on its albums");
    const { text } = parse(albumCommentSchema, req.body);
    const recent = await AlbumComment.countDocuments({ user: req.user._id, createdAt: { $gt: new Date(Date.now() - 60000) } });
    if (recent >= COMMENTS_PER_MINUTE) throw new HttpError(429, "You're commenting very fast. Wait a minute, then try again");

    const comment = await AlbumComment.create({ album: album._id, user: req.user._id, text });
    await Album.updateOne({ _id: album._id }, { $inc: { commentCount: 1 } });
    const admins = club.admins.filter((id) => String(id) !== String(req.user._id));
    await notifySafely(admins, {
      type: "album_comment",
      title: `${req.user.name} commented on ${album.title}`,
      body: text.length > 140 ? `${text.slice(0, 139)}…` : text,
      link: `/albums/${album._id}`,
    });
    const saved = await AlbumComment.findById(comment._id).populate("user", "name avatar").lean();
    res.status(201).json(albumCommentDto(saved, true));
  })
);

router.delete(
  "/:id/comments/:commentId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    const comment = isObjectId(req.params.commentId)
      ? await AlbumComment.findOne({ _id: req.params.commentId, album: album._id })
      : null;
    if (!comment) throw new HttpError(404, "Comment not found");
    const club = await findClubOr404(String(album.club));
    if (!canDeleteComment(req.user, comment, club)) throw new HttpError(403, "You can only delete your own comments");
    await comment.deleteOne();
    await Album.updateOne({ _id: album._id, commentCount: { $gt: 0 } }, { $inc: { commentCount: -1 } });
    res.status(204).end();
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
    res.status(201).json(await loadAlbum(album._id, req.user));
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
    res.json(await loadAlbum(album._id, req.user));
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
    res.status(201).json(await loadAlbum(album._id, req.user));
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
    res.json(await loadAlbum(album._id, req.user));
  })
);

router.delete(
  "/:id",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const album = await findAlbumOr404(req.params.id);
    assertCanManage(req.user, await findClubOr404(String(album.club)));
    await album.deleteOne();
    await AlbumLike.deleteMany({ album: album._id });
    await AlbumComment.deleteMany({ album: album._id });
    await deleteImages(album.photos.map((p) => p.image));
    res.status(204).end();
  })
);

export default router;
