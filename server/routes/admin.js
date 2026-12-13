import { Router } from "express";
import Club from "../models/Club.js";
import User from "../models/User.js";
import { requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { isObjectId, parse, roleSchema } from "../validate.js";
import { userDto } from "../serialize.js";
import { notifySafely } from "../notify.js";

const router = Router();

router.use(requireRole("SUPER_ADMIN"));

/** Every user, with the clubs each one runs. */
router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const [users, clubs] = await Promise.all([
      User.find().sort({ createdAt: 1 }).lean(),
      Club.find({ "admins.0": { $exists: true } }, { name: 1, admins: 1 }).sort({ name: 1 }).lean(),
    ]);
    const adminOf = new Map();
    for (const club of clubs) {
      for (const id of club.admins) {
        const key = String(id);
        if (!adminOf.has(key)) adminOf.set(key, []);
        adminOf.get(key).push({ id: String(club._id), name: club.name });
      }
    }
    res.json(users.map((u) => ({ ...userDto(u), adminOf: adminOf.get(String(u._id)) ?? [] })));
  })
);

// Make someone a super admin, or a student again. Club admins are chosen per club instead.
router.put(
  "/users/:id/role",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "User not found");
    const { role } = parse(roleSchema, req.body);
    if (String(req.user._id) === req.params.id) {
      throw new HttpError(400, "You cannot change your own role");
    }
    const user = await User.findById(req.params.id);
    if (!user) throw new HttpError(404, "User not found");
    if (user.role === role) return res.json(userDto(user));

    // Either way they stop being a club admin: students run no club, super admins run them all.
    const { modifiedCount } = await Club.updateMany({ admins: user._id }, { $pull: { admins: user._id } });
    const oldRole = user.role;
    user.role = role;
    await user.save();

    const body =
      role === "SUPER_ADMIN"
        ? "You can now create clubs, choose their admins and manage everything on CampusHub."
        : oldRole === "CLUB_ADMIN" || modifiedCount > 0
          ? "You are no longer a club admin. You can still register for events and join clubs."
          : "You can register for events and join clubs.";
    await notifySafely([user._id], {
      type: "role_changed",
      title: role === "SUPER_ADMIN" ? "You are now a super admin" : "Your account is now a student account",
      body,
      link: role === "SUPER_ADMIN" ? "/manage" : "/me",
    });
    return res.json(userDto(user));
  })
);

export default router;
