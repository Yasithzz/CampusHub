import { Router } from "express";
import User from "../models/User.js";
import { requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { isObjectId, parse, roleSchema } from "../validate.js";
import { userDto } from "../serialize.js";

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
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true });
    if (!user) throw new HttpError(404, "User not found");
    res.json(userDto(user));
  })
);

export default router;
