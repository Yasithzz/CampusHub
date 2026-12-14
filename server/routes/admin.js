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

/** Makes the user an admin of exactly these clubs, and tells them about each change. */
async function setAdminClubs(user, clubIds) {
  const ids = [...new Set(clubIds)];
  const chosen = await Club.find({ _id: { $in: ids } }, { name: 1, admins: 1 }).lean();
  if (chosen.length !== ids.length) throw new HttpError(404, "One of the chosen clubs no longer exists");

  const removed = await Club.find({ admins: user._id, _id: { $nin: ids } }, { name: 1 }).lean();
  const added = chosen.filter((club) => !club.admins.some((id) => String(id) === String(user._id)));

  await Club.updateMany({ _id: { $in: removed.map((c) => c._id) } }, { $pull: { admins: user._id } });
  // Admins are members too, so the club shows up in their My space.
  await Club.updateMany(
    { _id: { $in: ids } },
    { $addToSet: { admins: user._id, members: user._id }, $pull: { joinRequests: { user: user._id } } }
  );
  const oldRole = user.role;
  user.role = "CLUB_ADMIN";
  await user.save();

  if (oldRole === "SUPER_ADMIN") {
    await notifySafely([user._id], {
      type: "role_changed",
      title: "You are now a club admin",
      body: "You no longer manage all of CampusHub, only the clubs chosen for you.",
      link: "/manage",
    });
  }
  for (const club of added) {
    await notifySafely([user._id], {
      type: "club_admin",
      title: `You are now an admin of ${club.name}`,
      body: "You can add events, edit the club page and build its gallery from the Manage page.",
      link: `/manage?club=${club._id}`,
    });
  }
  for (const club of removed) {
    await notifySafely([user._id], {
      type: "club_admin",
      title: `You are no longer an admin of ${club.name}`,
      body: "A super admin removed you as a club admin. You are still a member of the club.",
      link: `/clubs/${club._id}`,
    });
  }
}

// Change someone's role. A club admin is always given the clubs they will run.
router.put(
  "/users/:id/role",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "User not found");
    const { role, clubIds } = parse(roleSchema, req.body);
    if (String(req.user._id) === req.params.id) {
      throw new HttpError(400, "You cannot change your own role");
    }
    const user = await User.findById(req.params.id);
    if (!user) throw new HttpError(404, "User not found");

    if (role === "CLUB_ADMIN") {
      await setAdminClubs(user, clubIds);
      return res.json(userDto(user));
    }
    if (user.role === role) return res.json(userDto(user));

    // Either way they stop being a club admin: students run no club, super admins oversee them all.
    const { modifiedCount } = await Club.updateMany({ admins: user._id }, { $pull: { admins: user._id } });
    // Super admins are not club members.
    if (role === "SUPER_ADMIN") {
      await Club.updateMany(
        { $or: [{ members: user._id }, { "joinRequests.user": user._id }] },
        { $pull: { members: user._id, joinRequests: { user: user._id } } }
      );
    }
    const oldRole = user.role;
    user.role = role;
    await user.save();

    const body =
      role === "SUPER_ADMIN"
        ? "You can now create and close clubs, choose their admins and look after every user on CampusHub."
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
