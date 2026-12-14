import { api, imageUrl } from "./api";

export const MAX_FILE_MB = 25; // largest photo people may pick
const MAX_SIDE = 1600; // longest side after shrinking

export const formatMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

/**
 * Shrinks a photo in the browser (longest side 1600px, JPEG) so uploads stay small and fast.
 * With `square`, the middle of the photo is cut to a square of that many pixels (for profile pictures and logos).
 */
async function shrinkImage(file, { square } = {}) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(`That image is ${formatMB(file.size)}. The limit is ${MAX_FILE_MB} MB.`);
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Could not read that image. Try a different file.");
  }
  const original = { bytes: file.size, width: bitmap.width, height: bitmap.height };
  let width, height, crop;
  if (square) {
    const side = Math.min(bitmap.width, bitmap.height);
    crop = [(bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side];
    width = height = Math.min(square, side);
  } else {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    width = Math.round(bitmap.width * scale);
    height = Math.round(bitmap.height * scale);
    crop = [0, 0, bitmap.width, bitmap.height];
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, ...crop, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("Could not read that image. Try a different file.");
  return { blob, original, uploaded: { bytes: blob.size, width, height } };
}

/** Uploads a picture. Returns its id plus the size before and after shrinking. */
export async function uploadImageWithInfo(file, options) {
  const { blob, original, uploaded } = await shrinkImage(file, options);
  const { id } = await api.upload("/images", blob);
  return { id, original, uploaded };
}

/** Uploads a picture and returns its id. */
export async function uploadImage(file) {
  return (await uploadImageWithInfo(file)).id;
}

/** File size in bytes of an image that is already uploaded (null if unknown). */
export async function fetchImageBytes(id) {
  try {
    const res = await fetch(imageUrl(id), { method: "HEAD" });
    const length = Number(res.headers.get("content-length"));
    return res.ok && length > 0 ? length : null;
  } catch {
    return null;
  }
}

/** Square profile picture, 400 × 400 px. Returns the updated account. */
export async function uploadAvatar(file) {
  const { blob } = await shrinkImage(file, { square: AVATAR_SIDE });
  return api.request("/me/avatar", { method: "PUT", raw: blob });
}

export const AVATAR_SIDE = 400;
