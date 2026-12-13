import { Router } from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import { signToken } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { loginSchema, parse, registerSchema } from "../validate.js";
import { accountDto } from "../serialize.js";

const router = Router();

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const { name, studentId, email, password } = parse(registerSchema, req.body);
    if (await User.exists({ email })) {
      throw new HttpError(409, "That email is already registered");
    }
    if (await User.exists({ studentId })) {
      throw new HttpError(409, "That student ID is already registered");
    }
    const user = await User.create({
      name,
      studentId,
      email,
      password: await bcrypt.hash(password, 10),
      role: "STUDENT",
    });
    res.status(201).json({ token: signToken(user), user: accountDto(user) });
  })
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const user = await User.findOne({ email });
    const ok = user && (await bcrypt.compare(password, user.password));
    if (!ok) throw new HttpError(401, "Incorrect email or password");
    res.json({ token: signToken(user), user: accountDto(user) });
  })
);

export default router;
