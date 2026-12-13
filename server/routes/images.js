import express, { Router } from "express";
import Image from "../models/Image.js";
import { requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { isObjectId } from "../validate.js";
import { MAX_IMAGE_BYTES, sniffImageType } from "../images.js";

const router = Router();

// Upload: send the image bytes as the request body (Content-Type: image/jpeg, png or webp).
router.post(
  "/",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  express.raw({ type: () => true, limit: MAX_IMAGE_BYTES }),
  asyncHandler(async (req, res) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length === 0) throw new HttpError(400, "Choose an image to upload");
    const contentType = sniffImageType(buf);
    if (!contentType) throw new HttpError(400, "Only JPG, PNG or WebP images are allowed");
    const image = await Image.create({ data: buf, contentType, size: buf.length, owner: req.user._id });
    res.status(201).json({ id: String(image._id) });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(404, "Image not found");
    const image = await Image.findById(req.params.id);
    if (!image) throw new HttpError(404, "Image not found");
    res.set({
      "Content-Type": image.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    res.send(image.data);
  })
);

export default router;
