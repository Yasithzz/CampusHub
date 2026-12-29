import { NOTIFICATION_SETTINGS } from "./notify.js";

// Turn database documents into the JSON shapes the frontend expects.
const idOf = (value) => String(value?._id ?? value);
const idOrNull = (value) => (value ? idOf(value) : null);

export const userDto = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
  studentId: u.studentId || "",
  avatarId: idOrNull(u.avatar),
});

/** The signed-in user's own account, with their settings. */
export const accountDto = (u) => ({
  ...userDto(u),
  notificationSettings: Object.fromEntries(
    NOTIFICATION_SETTINGS.map((key) => [key, u.notificationSettings?.[key] !== false])
  ),
});

export const notificationDto = (n) => ({
  id: String(n._id),
  type: n.type,
  title: n.title,
  body: n.body || "",
  link: n.link || "",
  read: Boolean(n.read),
  createdAt: new Date(n.createdAt).toISOString(),
});

const iso = (date) => new Date(date).toISOString();

export const clubDto = (club, currentUser) => ({
  id: String(club._id),
  name: club.name,
  description: club.description || "",
  kind: club.kind === "photos" ? "photos" : "events",
  albumComments: club.albumComments !== false,
  contactEmail: club.contactEmail || "",
  coverImageId: idOrNull(club.coverImage),
  logoImageId: idOrNull(club.logo),
  adminIds: (club.admins ?? []).map(idOf),
  admins: (club.admins ?? [])
    .filter((a) => a?.name)
    .map((a) => ({ id: idOf(a), name: a.name, avatarId: idOrNull(a.avatar) })),
  memberCount: club.members.length,
  member: Boolean(currentUser) && club.members.some((m) => String(m) === String(currentUser._id)),
  // Waiting for a club admin to approve the current user.
  requested: Boolean(currentUser) && (club.joinRequests ?? []).some((r) => String(r.user) === String(currentUser._id)),
  // How many students are waiting; only for the people who look after the club.
  requestCount:
    currentUser && (currentUser.role === "SUPER_ADMIN" || (club.admins ?? []).some((a) => idOf(a) === String(currentUser._id)))
      ? (club.joinRequests ?? []).length
      : 0,
});

/** Registration is open until the deadline (or, for older events without one, until the event starts). */
export const registrationDeadlineOf = (event) => event.registrationDeadline ?? event.eventDate;

/** No seats left. Registration closes by itself, and opens again if someone cancels before the deadline. */
export const isFull = (event) => event.seatsLeft <= 0;

export const isRegistrationOpen = (event, now = Date.now()) =>
  !event.cancelled &&
  !isFull(event) &&
  now < new Date(registrationDeadlineOf(event)).getTime() &&
  now < new Date(event.eventDate).getTime();

export const fieldDto = (f) => ({
  id: String(f._id),
  label: f.label,
  type: f.type,
  required: Boolean(f.required),
  options: f.options ?? [],
});

// Older events have no end time: they count as on for this many hours after they start.
export const LIVE_HOURS = 3;

/** When the event finishes: its end time, or LIVE_HOURS after the start for older events. */
export const endOf = (event) =>
  event.endDate ? new Date(event.endDate) : new Date(new Date(event.eventDate).getTime() + LIVE_HOURS * 3600000);

/** True from the event's start until it ends, unless it was cancelled. */
export const inLiveWindow = (event, now = Date.now()) =>
  !event.cancelled && new Date(event.eventDate).getTime() <= now && now < endOf(event).getTime();

export const eventDto = (event) => ({
  id: String(event._id),
  title: event.title,
  description: event.description || "",
  eventDate: iso(event.eventDate),
  endDate: event.endDate ? iso(event.endDate) : null,
  venue: event.venue,
  capacity: event.capacity,
  registeredCount: event.capacity - event.seatsLeft,
  registrationDeadline: iso(registrationDeadlineOf(event)),
  registrationOpen: isRegistrationOpen(event),
  full: isFull(event),
  cancelled: Boolean(event.cancelled),
  cancelReason: event.cancelReason || "",
  postponedFrom: event.postponedFrom ? iso(event.postponedFrom) : null,
  postponeReason: event.postponeReason || "",
  liveApproved: Boolean(event.liveApprovedAt),
  imageId: idOrNull(event.image),
  featured: Boolean(event.featured),
  fields: (event.fields ?? []).map(fieldDto),
  photoIds: (event.photos ?? []).map(String),
  ticketed: Boolean(event.ticketed),
  ticketTypes: (event.ticketTypes ?? []).map(ticketTypeDto),
  scannerIds: (event.scanners ?? []).map(idOf),
  clubId: idOf(event.club),
  clubName: event.club?.name ?? "",
});

export const galleryItemDto = (item, eventTitles = new Map()) => ({
  id: String(item._id),
  imageId: idOf(item.image),
  caption: item.caption || "",
  eventId: idOrNull(item.event),
  eventTitle: item.event ? eventTitles.get(String(item.event)) ?? "" : "",
  createdAt: iso(item.createdAt ?? Date.now()),
});

/** An album as a card: its cover, how many photos, and the event it mentions. */
export const albumSummaryDto = (album) => {
  const photos = album.photos ?? [];
  const cover = photos.find((p) => String(p._id) === String(album.cover)) ?? photos[0];
  const club = album.club && typeof album.club === "object" && album.club.name ? album.club : null;
  const event = album.event && typeof album.event === "object" && album.event.title ? album.event : null;
  return {
    id: String(album._id),
    title: album.title,
    description: album.description || "",
    clubId: club ? String(club._id) : idOf(album.club),
    clubName: club?.name ?? "",
    clubLogoId: club ? idOrNull(club.logo) : null,
    event: event
      ? { id: String(event._id), title: event.title, eventDate: iso(event.eventDate), clubName: event.club?.name ?? "" }
      : null,
    coverImageId: cover ? String(cover.image) : null,
    coverPhotoId: cover ? String(cover._id) : null,
    // The cover and the next few photos, for the collage on album cards.
    previewImageIds: (cover ? [cover, ...photos.filter((p) => p !== cover)] : []).slice(0, 4).map((p) => String(p.image)),
    photoCount: photos.length,
    likeCount: album.likeCount ?? 0,
    commentCount: album.commentCount ?? 0,
    // Whether the club takes comments on its albums.
    commentsOn: club ? club.albumComments !== false : true,
    createdAt: iso(album.createdAt ?? Date.now()),
  };
};

/** A comment, with who wrote it and whether the current user may delete it. */
export const albumCommentDto = (comment, canDelete) => ({
  id: String(comment._id),
  text: comment.text,
  author: comment.user?.name
    ? { id: String(comment.user._id), name: comment.user.name, avatarId: idOrNull(comment.user.avatar) }
    : { id: null, name: "Former member", avatarId: null },
  canDelete: Boolean(canDelete),
  createdAt: iso(comment.createdAt),
});

/** An album with all its photos, newest last (in the order they were added). */
export const albumDto = (album) => ({
  ...albumSummaryDto(album),
  photos: (album.photos ?? []).map((p) => ({ id: String(p._id), imageId: String(p.image), caption: p.caption || "" })),
});

/** A ticket with the event it is for, for the person who holds it. */
/** A ticket type: left is how many of it can still be bought, or null when only the venue limits it. */
export const ticketTypeDto = (t) => ({
  id: String(t._id),
  title: t.title,
  price: t.price,
  admits: t.admits ?? 1,
  limit: t.limit ?? null,
  left: t.limit ? Math.max(t.limit - (t.taken ?? 0), 0) : null,
});

export const ticketDto = (ticket) => {
  const event = ticket.event && typeof ticket.event === "object" && ticket.event.title ? ticket.event : null;
  return {
    id: String(ticket._id),
    code: ticket.code,
    typeTitle: ticket.typeTitle,
    price: ticket.price,
    admits: ticket.admits ?? 1,
    status: ticket.status,
    usedAt: ticket.usedAt ? iso(ticket.usedAt) : null,
    orderId: idOf(ticket.order),
    eventId: event ? String(event._id) : idOf(ticket.event),
    event: event
      ? {
          id: String(event._id),
          title: event.title,
          eventDate: iso(event.eventDate),
          endDate: event.endDate ? iso(event.endDate) : null,
          venue: event.venue,
          imageId: idOrNull(event.image),
          cancelled: Boolean(event.cancelled),
          clubName: event.club?.name ?? "",
        }
      : null,
    createdAt: iso(ticket.createdAt ?? Date.now()),
  };
};

/** Places an order takes at the venue (orders from before packages counted one per ticket). */
export const peopleIn = (order) => order.people ?? order.quantity;

export const orderDto = (order, tickets = []) => ({
  id: String(order._id),
  status: order.status,
  items: order.items.map((i) => ({ typeId: String(i.type), title: i.title, price: i.price, quantity: i.quantity, admits: i.admits ?? 1 })),
  quantity: order.quantity,
  people: peopleIn(order),
  amount: order.amount,
  currency: order.currency,
  method: order.method || "",
  expiresAt: iso(order.expiresAt),
  paidAt: order.paidAt ? iso(order.paidAt) : null,
  eventId: idOf(order.event),
  tickets: tickets.map(ticketDto),
});
