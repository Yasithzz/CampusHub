import { Router } from "express";
import Club from "../models/Club.js";
import { requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { clubSchema, isObjectId, parse } from "../validate.js";
import { clubDto } from "../serialize.js";

const router = Router();

export async function findClubOr404(id) {
  if (!isObjectId(id)) throw new HttpError(404, "Club not found");
  const club = await Club.findById(id);
  if (!club) throw new HttpError(404, "Club not found");
  return club;
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const clubs = await Club.find().sort({ name: 1 }).populate("admin", "name").lean();
    res.json(clubs.map((c) => clubDto(c, req.user)));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Club not found");
    const club = await Club.findById(req.params.id).populate("admin", "name").lean();
    if (!club) throw new HttpError(404, "Club not found");
    res.json(clubDto(club, req.user));
  })
);

router.post(
  "/",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const { name, description } = parse(clubSchema, req.body);
    const nameLower = name.toLowerCase();
    if (await Club.exists({ nameLower })) {
      throw new HttpError(409, "A club with that name already exists");
    }
    const club = await Club.create({
      name,
      nameLower,
      description,
      admin: req.user._id,
      members: [req.user._id],
    });
    const populated = await Club.findById(club._id).populate("admin", "name").lean();
    res.status(201).json(clubDto(populated, req.user));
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
