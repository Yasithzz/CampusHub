import { Router } from "express";
import Album from "../models/Album.js";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import { asyncHandler } from "../errors.js";
import { formatWhen } from "../dates.js";
import { isObjectId } from "../validate.js";

// Link previews. WhatsApp, Facebook, Telegram and other apps read a page's <meta> tags
// without running JavaScript, so vercel.json sends their requests for an event or club
// page here. The page's own HTML is returned with the title, description and picture
// of that event or club added, so a shared link shows them.

const router = Router();

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const clip = (text, max) => {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

const originOf = (req) => {
  const host = req.get("x-forwarded-host") || req.get("host");
  const proto = (req.get("x-forwarded-proto") || req.protocol || "https").split(",")[0];
  return `${proto}://${host}`;
};

// The built index.html, fetched once from the static files so the app still loads
// for anyone who is not a preview bot but reaches this route.
let shellCache = null;
async function loadShell(origin) {
  if (shellCache) return shellCache;
  try {
    const res = await fetch(`${origin}/index.html`, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const html = await res.text();
      if (html.includes("</head>")) shellCache = html;
      return html;
    }
  } catch {
    // fall through to the plain page below
  }
  return null;
}

/** The meta tags for one page. */
export function metaTags({ title, description, image, url }) {
  const tags = [
    ["og:type", "website"],
    ["og:site_name", "CampusHub"],
    ["og:title", title],
    ["og:description", description],
    ["og:url", url],
    ["og:image", image],
    ["og:image:alt", title],
  ]
    .map(([property, content]) => `<meta property="${property}" content="${escapeHtml(content)}" />`)
    .concat([
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
      `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
      `<meta name="description" content="${escapeHtml(description)}" />`,
    ]);
  return tags.join("\n    ");
}

async function sendPage(req, res, page) {
  const origin = originOf(req);
  const full = {
    ...page,
    url: `${origin}${page.path}`,
    image: page.imageId ? `${origin}/api/images/${page.imageId}` : `${origin}/images/og-default.jpg`,
  };
  const tags = metaTags(full);
  const title = `<title>${escapeHtml(full.title)} · CampusHub</title>`;
  const shell = await loadShell(origin);
  const html = shell
    ? shell
        .replace(/<meta name="description"[^>]*>\s*/i, "")
        .replace(/<title>[^<]*<\/title>/i, "")
        .replace("</head>", `    ${title}\n    ${tags}\n  </head>`)
    : `<!doctype html><html lang="en"><head><meta charset="UTF-8" />${title}${tags}</head>` +
      `<body><a href="${escapeHtml(full.url)}">${escapeHtml(full.title)}</a></body></html>`;
  res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" });
  res.send(html);
}

const fallback = { title: "CampusHub", description: "Find campus events, join clubs and register in one place." };

router.get(
  "/events/:id",
  asyncHandler(async (req, res) => {
    const event = isObjectId(req.params.id)
      ? await Event.findById(req.params.id).populate("club", "name coverImage")
      : null;
    if (!event) return sendPage(req, res, { ...fallback, path: req.originalUrl.replace(/^\/api\/share/, "") });
    const when = event.cancelled ? "Cancelled" : formatWhen(event.eventDate);
    const facts = [when, event.venue, event.club?.name].filter(Boolean).join(" · ");
    return sendPage(req, res, {
      title: event.title,
      description: clip(`${facts}. ${event.description || "Register on CampusHub."}`, 200),
      imageId: event.image ?? event.club?.coverImage,
      path: `/events/${event.id}`,
    });
  })
);

router.get(
  "/clubs/:id",
  asyncHandler(async (req, res) => {
    const club = isObjectId(req.params.id) ? await Club.findById(req.params.id) : null;
    if (!club) return sendPage(req, res, { ...fallback, path: req.originalUrl.replace(/^\/api\/share/, "") });
    return sendPage(req, res, {
      title: club.name,
      description: clip(club.description || `Join ${club.name} on CampusHub.`, 200),
      imageId: club.coverImage ?? club.logo,
      path: `/clubs/${club.id}`,
    });
  })
);

router.get(
  "/albums/:id",
  asyncHandler(async (req, res) => {
    const album = isObjectId(req.params.id) ? await Album.findById(req.params.id).populate("club", "name") : null;
    if (!album) return sendPage(req, res, { ...fallback, path: req.originalUrl.replace(/^\/api\/share/, "") });
    const cover = album.photos.find((p) => String(p._id) === String(album.cover)) ?? album.photos[0];
    const count = `${album.photos.length} photo${album.photos.length === 1 ? "" : "s"}`;
    const facts = [count, album.club?.name].filter(Boolean).join(" · ");
    return sendPage(req, res, {
      title: album.title,
      description: clip(`${facts}. ${album.description || "See the album on CampusHub."}`, 200),
      imageId: cover?.image,
      path: `/albums/${album.id}`,
    });
  })
);

export default router;
