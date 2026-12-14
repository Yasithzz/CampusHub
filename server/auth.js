import jwt from "jsonwebtoken";
import User from "./models/User.js";
import { HttpError, asyncHandler } from "./errors.js";

const getSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET is missing or too short");
  }
  return secret;
};

export const signToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.role, v: user.tokenVersion ?? 0 }, getSecret(), { expiresIn: "7d" });

/** Attaches req.user (a User document) when a valid Bearer token is sent, otherwise null. */
export const authOptional = asyncHandler(async (req, res, next) => {
  req.user = null;
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    try {
      const payload = jwt.verify(header.slice(7), getSecret());
      const user = await User.findById(payload.sub);
      // A token from before the last password change no longer counts.
      req.user = user && (payload.v ?? 0) === (user.tokenVersion ?? 0) ? user : null;
    } catch {
      req.user = null;
    }
  }
  next();
});

export const requireAuth = (req, res, next) => {
  if (!req.user) return next(new HttpError(401, "Please log in to continue"));
  return next();
};

export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(new HttpError(401, "Please log in to continue"));
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, "You do not have permission to do that"));
    }
    return next();
  };

/** True when the user is one of the club's admins. */
export const isClubAdmin = (user, club) =>
  Boolean(user) && (club.admins ?? []).some((a) => String(a?._id ?? a) === String(user._id));

/** Things only the club's own admins do: events, the Spotlight and the gallery. Super admins oversee instead. */
export function assertRunsClub(user, club) {
  if (!isClubAdmin(user, club)) {
    throw new HttpError(403, user.role === "SUPER_ADMIN" ? "Only the club's admins can do that" : "You can only manage your own club");
  }
}

/** Super admins oversee every club; club admins only the clubs they were made admins of. */
export function assertCanManage(user, club) {
  if (user.role !== "SUPER_ADMIN" && !isClubAdmin(user, club)) {
    throw new HttpError(403, "You can only manage your own club");
  }
}
