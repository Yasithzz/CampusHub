import { Router } from "express";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import PasswordReset from "../models/PasswordReset.js";
import User from "../models/User.js";
import { signToken } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { forgotPasswordSchema, loginSchema, parse, registerSchema, resetCodeSchema, resetPasswordSchema } from "../validate.js";
import { accountDto } from "../serialize.js";
import { canSendMail, sendMail } from "../mail.js";
import { notifySafely } from "../notify.js";

// Password reset: a 6-digit code goes to the account's email, and the right code gives a
// short-lived token that sets a new password.
export const RESET_CODE_MINUTES = 10;
export const RESET_MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const SET_PASSWORD_MINUTES = 15;

const digest = (value) => createHmac("sha256", process.env.JWT_SECRET).update(value).digest("hex");
const sameDigest = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function resetEmail(name, code) {
  const first = name.split(/\s+/)[0];
  const text = [
    `Hi ${first},`,
    "",
    `Your CampusHub password reset code is ${code}.`,
    `It works for ${RESET_CODE_MINUTES} minutes. If you did not ask to reset your password, ignore this email: your password stays the same.`,
  ].join("\n");
  const html = `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#0e0c1f">
  <p style="font-weight:800;font-size:18px;margin:0 0 20px">Campus<span style="color:#5b45f5">Hub</span></p>
  <p style="margin:0 0 12px">Hi ${first.replace(/[<>&"]/g, "")},</p>
  <p style="margin:0 0 16px">Use this code to reset your CampusHub password:</p>
  <p style="font-size:32px;font-weight:800;letter-spacing:8px;margin:0 0 16px;padding:14px 0;text-align:center;background:#efecff;border-radius:12px">${code}</p>
  <p style="color:#5e5b74;font-size:14px;margin:0">It works for ${RESET_CODE_MINUTES} minutes. If you did not ask to reset your password, ignore this email: your password stays the same.</p>
</div>`;
  return { subject: `${code} is your CampusHub reset code`, text, html };
}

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

// Step 1: email a reset code. The answer is the same whether or not the email has an account.
router.post(
  "/forgot",
  asyncHandler(async (req, res) => {
    const { email } = parse(forgotPasswordSchema, req.body);
    if (!canSendMail()) throw new HttpError(503, "Password reset by email is not set up yet. Ask a CampusHub admin for help");
    const user = await User.findOne({ email });
    if (user) {
      const last = await PasswordReset.findOne({ user: user._id }, { sentAt: 1 }).lean();
      const tooSoon = last && Date.now() - last.sentAt.getTime() < RESEND_SECONDS * 1000;
      if (!tooSoon) {
        const code = String(randomInt(0, 1000000)).padStart(6, "0");
        await PasswordReset.updateOne(
          { user: user._id },
          {
            $set: {
              codeHash: digest(`${user._id}:${code}`),
              attempts: 0,
              sentAt: new Date(),
              expiresAt: new Date(Date.now() + RESET_CODE_MINUTES * 60000),
            },
            $unset: { tokenHash: 1 },
          },
          { upsert: true }
        );
        try {
          await sendMail({ to: user.email, ...resetEmail(user.name, code) });
        } catch (err) {
          console.error("Reset email failed:", err.message);
          await PasswordReset.deleteOne({ user: user._id });
          throw new HttpError(502, "We could not send the email just now. Please try again in a moment");
        }
      }
    }
    res.json({ minutes: RESET_CODE_MINUTES, resendSeconds: RESEND_SECONDS });
  })
);

// Step 2: check the code. Each try counts, so the code cannot be guessed.
router.post(
  "/forgot/verify",
  asyncHandler(async (req, res) => {
    const { email, code } = parse(resetCodeSchema, req.body);
    const expired = new HttpError(400, "That code has expired or was already used. Ask for a new code");
    const user = await User.findOne({ email }, { _id: 1 }).lean();
    if (!user) throw expired;
    // Count the try before checking it, atomically, so guesses sent together still run out.
    const reset = await PasswordReset.findOneAndUpdate(
      { user: user._id, expiresAt: { $gt: new Date() }, attempts: { $lt: RESET_MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { new: true }
    );
    if (!reset) {
      await PasswordReset.deleteOne({ user: user._id, attempts: { $gte: RESET_MAX_ATTEMPTS } });
      throw expired;
    }
    if (!sameDigest(digest(`${user._id}:${code}`), reset.codeHash)) {
      const left = RESET_MAX_ATTEMPTS - reset.attempts;
      if (left <= 0) {
        await PasswordReset.deleteOne({ _id: reset._id });
        throw new HttpError(400, "Too many wrong codes. Ask for a new code");
      }
      throw new HttpError(400, `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left`);
    }
    const resetToken = randomBytes(24).toString("base64url");
    await PasswordReset.updateOne(
      { _id: reset._id },
      { $set: { tokenHash: digest(resetToken), codeHash: digest(randomBytes(16).toString("hex")), expiresAt: new Date(Date.now() + SET_PASSWORD_MINUTES * 60000) } }
    );
    res.json({ resetToken });
  })
);

// Step 3: set the new password, log out other devices, and log in here.
router.post(
  "/forgot/reset",
  asyncHandler(async (req, res) => {
    const { email, resetToken, newPassword } = parse(resetPasswordSchema, req.body);
    const user = await User.findOne({ email });
    const reset =
      user &&
      (await PasswordReset.findOneAndDelete({ user: user._id, tokenHash: digest(resetToken), expiresAt: { $gt: new Date() } }));
    if (!reset) throw new HttpError(400, "This reset has expired. Ask for a new code and start again");
    user.password = await bcrypt.hash(newPassword, 10);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();
    await notifySafely([user._id], {
      type: "security",
      title: "Your password was reset",
      body: "You reset your password with a code sent to your email, and were logged out on your other devices. If this was not you, contact a CampusHub admin.",
      link: "/settings",
    });
    res.json({ token: signToken(user), user: accountDto(user) });
  })
);

export default router;
