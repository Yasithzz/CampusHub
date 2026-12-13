import { Router } from "express";
import User from "../models/User.js";
import { requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { isObjectId, parse, roleSchema } from "../validate.js";
import { userDto } from "../serialize.js";
import { notifySafely } from "../notify.js";

const router = Router();

router.use(requireRole("SUPER_ADMIN"));

router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const users = await User.find().sort({ createdAt: 1 }).lean();
    res.json(users.map(userDto));
  })
);

router.put(
  "/users/:id/role",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "User not found");
    const { role } = parse(roleSchema, req.body);
    if (String(req.user._id) === req.params.id) {
      throw new HttpError(400, "You cannot change your own role");
    }
    const before = await User.findByIdAndUpdate(req.params.id, { role });
    if (!before) throw new HttpError(404, "User not found");
    const user = { ...before.toObject(), role };
    if (before.role === role) return res.json(userDto(user));
    const what = {
      STUDENT: "Student. You can register for events and join clubs.",
      CLUB_ADMIN: "Club admin. You can now create and manage your own club from the Manage page.",
      SUPER_ADMIN: "Super admin. You can now manage every club and all users.",
    }[role];
    await notifySafely([user._id], {
      type: "role_changed",
      title: "Your account role changed",
      body: `${req.user.name} made you a ${what}`,
      link: role === "STUDENT" ? "/me" : "/manage",
    });
    return res.json(userDto(user));
  })
);

export default router;
