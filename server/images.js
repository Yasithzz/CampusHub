import Image from "./models/Image.js";
import { HttpError } from "./errors.js";
import { isObjectId } from "./validate.js";

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** Detects the real file type from its first bytes (the Content-Type header can lie). */
export function sniffImageType(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function assertImage(id) {
  if (!isObjectId(id) || !(await Image.exists({ _id: id }))) {
    throw new HttpError(400, "Image not found. Please upload it again");
  }
}

export async function deleteImages(ids) {
  const list = ids.filter(Boolean).map(String);
  if (list.length > 0) await Image.deleteMany({ _id: { $in: list } });
}
