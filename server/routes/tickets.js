import express, { Router } from "express";
import Club from "../models/Club.js";
import Event from "../models/Event.js";
import Order from "../models/Order.js";
import Registration from "../models/Registration.js";
import Ticket from "../models/Ticket.js";
import User from "../models/User.js";
import { assertCanManage, assertRunsClub, isClubAdmin, requireAuth, requireRole } from "../auth.js";
import { HttpError, asyncHandler } from "../errors.js";
import { checkoutSchema, isObjectId, parse, scannersSchema, ticketCheckSchema } from "../validate.js";
import { orderDto, peopleIn, registrationDeadlineOf, ticketDto } from "../serialize.js";
import { demoPaymentsAllowed, formatAmount, newTicketCode, payhereCheckout, payhereConfig, verifyPayhereNotice } from "../payments.js";
import { notifySafely } from "../notify.js";
import { formatWhen } from "../dates.js";

// Ticket sales for ticketed events: checkout through PayHere, the buyer's tickets with
// their QR codes, and checking tickets at the door.
const router = Router();

// How long tickets are held for someone who is paying.
export const HOLD_MINUTES = 30;
export const MAX_TICKETS_PER_ORDER = 10;

const originOf = (req) => {
  const host = req.get("x-forwarded-host") || req.get("host");
  const proto = (req.get("x-forwarded-proto") || req.protocol || "https").split(",")[0];
  return `${proto}://${host}`;
};

const lkr = (amount) => `LKR ${Number(amount).toLocaleString("en-LK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

async function findEventOr404(id) {
  if (!isObjectId(id)) throw new HttpError(404, "Event not found");
  const event = await Event.findById(id);
  if (!event) throw new HttpError(404, "Event not found");
  return event;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The update that takes an order's places and tickets (sign -1), or gives them back (+1):
 * the venue's free places, and each ticket type's count. A type the club has removed since is skipped.
 */
function placesUpdate(items, people, sign) {
  const inc = { seatsLeft: sign * people };
  const arrayFilters = [];
  items.forEach((item, i) => {
    inc[`ticketTypes.$[t${i}].taken`] = -sign * item.quantity;
    inc[`ticketTypes.$[t${i}].left`] = sign * item.quantity;
    arrayFilters.push({ [`t${i}._id`]: item.type });
  });
  return [{ $inc: inc }, { arrayFilters }];
}

/** Ends one order that was not paid, and puts its tickets back on sale. */
async function closeOrder(order, status, from = ["pending"]) {
  const closed = await Order.findOneAndUpdate({ _id: order._id, status: { $in: from } }, { $set: { status } });
  if (closed && closed.status === "pending") {
    await Event.updateOne({ _id: closed.event }, ...placesUpdate(closed.items, peopleIn(closed), 1));
  }
  return Boolean(closed);
}

/** Orders left unpaid past their hold time give their tickets back. */
export async function releaseExpired(filter = {}) {
  const stale = await Order.find({ ...filter, status: "pending", expiresAt: { $lt: new Date() } }, { _id: 1 }).lean();
  for (const order of stale) await closeOrder(order, "expired");
}

/** Marks an order paid, issues its tickets, and lets the buyer (and, once sold out, the club) know. */
export async function fulfillOrder(orderId, { method, paymentId = "" }) {
  const before = await Order.findOneAndUpdate(
    { _id: orderId, status: { $in: ["pending", "expired", "cancelled", "failed"] } },
    { $set: { status: "paid", paidAt: new Date(), method, paymentId } }
  );
  if (!before) return null; // already paid, or unknown
  // A payment that arrives after the hold ran out takes its tickets again if they are still there.
  if (before.status !== "pending") {
    const people = peopleIn(before);
    await Event.updateOne({ _id: before.event, seatsLeft: { $gte: people } }, ...placesUpdate(before.items, people, -1));
  }
  const tickets = before.items.flatMap((item) =>
    Array.from({ length: item.quantity }, () => ({
      code: newTicketCode(),
      order: before._id,
      event: before.event,
      user: before.user,
      typeTitle: item.title,
      price: item.price,
      admits: item.admits ?? 1,
    }))
  );
  await Ticket.insertMany(tickets);

  // Ticket holders count as going: the event shows in My space, with reminders.
  const user = await User.findById(before.user, { studentId: 1 }).lean();
  await Registration.updateOne(
    { event: before.event, user: before.user },
    { $setOnInsert: { event: before.event, user: before.user, studentId: user?.studentId ?? "", answers: [] } },
    { upsert: true }
  );

  const event = await Event.findById(before.event, { title: 1, eventDate: 1, venue: 1, seatsLeft: 1, capacity: 1, club: 1 }).lean();
  await notifySafely([before.user], {
    type: "ticket_purchased",
    title: `Your ${tickets.length === 1 ? "ticket" : `${tickets.length} tickets`} for ${event?.title ?? "the event"}`,
    body: `Paid ${lkr(before.amount)}. ${event ? `${formatWhen(event.eventDate)} at ${event.venue}. ` : ""}Show the QR code at the door.`,
    link: `/tickets`,
  });
  if (event && event.seatsLeft <= 0) {
    const club = await Club.findById(event.club, { admins: 1 }).lean();
    await notifySafely(club?.admins ?? [], {
      type: "event_full",
      title: `${event.title} is sold out`,
      body: `All ${event.capacity} places are taken. Raise the maximum people if the venue has room.`,
      link: `/manage/events/${event._id}/tickets`,
    });
  }
  return before;
}

async function orderForOwner(id, user) {
  if (!isObjectId(id)) throw new HttpError(404, "Order not found");
  const order = await Order.findById(id);
  if (!order || String(order.user) !== String(user._id)) throw new HttpError(404, "Order not found");
  return order;
}

async function sendOrder(res, orderId) {
  const order = await Order.findById(orderId).lean();
  const tickets =
    order.status === "paid"
      ? await Ticket.find({ order: order._id }).populate({ path: "event", populate: { path: "club", select: "name" } }).lean()
      : [];
  const event = await Event.findById(order.event, { title: 1, eventDate: 1, venue: 1, image: 1 }).lean();
  res.json({
    ...orderDto(order, tickets),
    event: event
      ? { id: String(event._id), title: event.title, eventDate: event.eventDate.toISOString(), venue: event.venue, imageId: event.image ? String(event.image) : null }
      : null,
    demo: demoPaymentsAllowed(),
  });
}

// Start buying tickets: hold them, then hand the browser what it needs to pay.
router.post(
  "/checkout",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user.role === "SUPER_ADMIN") throw new HttpError(403, "Super admin accounts do not buy tickets");
    const { eventId, items, phone } = parse(checkoutSchema, req.body);
    const payhere = payhereConfig();
    if (!payhere && !demoPaymentsAllowed()) {
      throw new HttpError(503, "Online payments are not set up yet. Please try again later");
    }
    const event = await findEventOr404(eventId);
    if (!event.ticketed) throw new HttpError(400, "This event does not sell tickets. Register for it instead");
    if (event.cancelled) throw new HttpError(400, "This event was cancelled");
    const now = Date.now();
    if (event.eventDate.getTime() <= now) throw new HttpError(400, "This event has already started");
    if (new Date(registrationDeadlineOf(event)).getTime() <= now) throw new HttpError(400, "Ticket sales for this event have closed");

    const chosen = [];
    for (const { typeId, quantity } of items) {
      if (quantity === 0) continue;
      const type = event.ticketTypes.id(typeId);
      if (!type) throw new HttpError(400, "That ticket type is no longer sold. Refresh the page and try again");
      const same = chosen.find((c) => String(c.type) === String(type._id));
      if (same) same.quantity += quantity;
      else chosen.push({ type: type._id, title: type.title, price: type.price, quantity, admits: type.admits ?? 1 });
    }
    const quantity = chosen.reduce((n, c) => n + c.quantity, 0);
    const people = chosen.reduce((n, c) => n + c.quantity * c.admits, 0);
    if (quantity === 0) throw new HttpError(400, "Choose at least one ticket");
    if (quantity > MAX_TICKETS_PER_ORDER) throw new HttpError(400, `You can buy up to ${MAX_TICKETS_PER_ORDER} tickets at a time`);
    const amount = Math.round(chosen.reduce((sum, c) => sum + c.price * c.quantity, 0) * 100) / 100;

    // Hold the tickets atomically: only while the venue has room for everyone they let in,
    // and each type with its own limit has enough left.
    await releaseExpired({ event: event._id });
    const limited = chosen.filter((c) => event.ticketTypes.id(c.type).limit);
    const room = { _id: event._id, seatsLeft: { $gte: people } };
    if (limited.length) {
      room.$and = limited.map((c) => ({ ticketTypes: { $elemMatch: { _id: c.type, left: { $gte: c.quantity } } } }));
    }
    const held = await Event.updateOne(room, ...placesUpdate(chosen, people, -1));
    if (held.modifiedCount === 0) {
      const current = await Event.findById(event._id, { seatsLeft: 1, ticketTypes: 1 }).lean();
      const short = limited
        .map((c) => ({ c, type: current?.ticketTypes.find((t) => String(t._id) === String(c.type)) }))
        .find(({ c, type }) => type && type.limit - (type.taken ?? 0) < c.quantity);
      if (short) {
        const left = Math.max(short.type.limit - (short.type.taken ?? 0), 0);
        throw new HttpError(409, left > 0 ? `Only ${plural(left, `${short.type.title} ticket is`, `${short.type.title} tickets are`)} left` : `${short.type.title} tickets are sold out`);
      }
      const left = current?.seatsLeft ?? 0;
      throw new HttpError(
        409,
        left <= 0
          ? "This event is sold out"
          : people > quantity
            ? `Only ${plural(left, "place is", "places are")} left, and these tickets need ${people}`
            : `Only ${plural(left, "ticket is", "tickets are")} left`
      );
    }
    let order;
    try {
      order = await Order.create({
        user: req.user._id,
        event: event._id,
        items: chosen,
        quantity,
        people,
        amount,
        phone,
        expiresAt: new Date(now + HOLD_MINUTES * 60000),
      });
    } catch (err) {
      await Event.updateOne({ _id: event._id }, ...placesUpdate(chosen, people, 1));
      throw err;
    }

    if (!payhere) return res.status(201).json({ orderId: String(order._id), demo: true });
    const origin = originOf(req);
    res.status(201).json({
      orderId: String(order._id),
      payment: payhereCheckout(payhere, {
        orderId: String(order._id),
        amount,
        currency: order.currency,
        items: `${event.title}: ${chosen.map((c) => `${c.quantity} × ${c.title}`).join(", ")}`,
        user: req.user,
        phone,
        returnUrl: `${origin}/orders/${order._id}`,
        cancelUrl: `${origin}/orders/${order._id}?cancelled=1`,
        notifyUrl: `${origin}/api/tickets/payhere/notify`,
      }),
    });
  })
);

// PayHere calls this, server to server, when a payment succeeds or fails.
router.post(
  "/payhere/notify",
  express.urlencoded({ extended: false, limit: "20kb" }),
  asyncHandler(async (req, res) => {
    const payhere = payhereConfig();
    if (!payhere || !verifyPayhereNotice(payhere, req.body)) return res.status(400).send("bad signature");
    const { order_id, payhere_amount, payhere_currency, status_code, payment_id } = req.body;
    const order = isObjectId(order_id) ? await Order.findById(order_id) : null;
    if (!order) return res.status(200).send("unknown order");
    const code = Number(status_code);
    if (code === 2) {
      if (payhere_currency !== order.currency || payhere_amount !== formatAmount(order.amount)) {
        console.error(`PayHere amount mismatch for order ${order._id}`);
        return res.status(200).send("amount mismatch");
      }
      await fulfillOrder(order._id, { method: "payhere", paymentId: String(payment_id ?? "") });
    } else if (code === -1) {
      await closeOrder(order, "cancelled");
    } else if (code === -2) {
      await closeOrder(order, "failed");
    }
    res.status(200).send("ok");
  })
);

router.get(
  "/orders/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await orderForOwner(req.params.id, req.user);
    if (order.status === "pending" && order.expiresAt < new Date()) await closeOrder(order, "expired");
    await sendOrder(res, order._id);
  })
);

// The buyer leaves the payment page without paying.
router.post(
  "/orders/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await orderForOwner(req.params.id, req.user);
    await closeOrder(order, "cancelled");
    await sendOrder(res, order._id);
  })
);

// Test payments, only where no payment gateway is set up (development and tests).
router.post(
  "/orders/:id/demo-pay",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!demoPaymentsAllowed()) throw new HttpError(404, "Not found");
    const order = await orderForOwner(req.params.id, req.user);
    if (order.status !== "pending") throw new HttpError(400, "This order can no longer be paid. Start again from the event page");
    await fulfillOrder(order._id, { method: "demo", paymentId: `TEST-${Date.now()}` });
    await sendOrder(res, order._id);
  })
);

// The signed-in person's tickets, newest event first.
router.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const tickets = await Ticket.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate({ path: "event", select: "title eventDate endDate venue image cancelled club", populate: { path: "club", select: "name" } })
      .lean();
    res.json(tickets.filter((t) => t.event).map(ticketDto));
  })
);

/** Club admins of the event's club, super admins, and the people chosen to scan. */
async function assertCanScan(user, event) {
  if (user.role === "SUPER_ADMIN") return;
  if ((event.scanners ?? []).some((id) => String(id) === String(user._id))) return;
  const club = await Club.findById(event.club, { admins: 1 }).lean();
  if (club && isClubAdmin(user, club)) return;
  throw new HttpError(403, "You are not a ticket scanner for this event");
}

// Scanning a ticket at the door. A valid ticket is marked used, so it cannot get in twice.
router.post(
  "/check",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { eventId, code: raw } = parse(ticketCheckSchema, req.body);
    const event = await findEventOr404(eventId);
    await assertCanScan(req.user, event);
    // The QR code holds "CAMPUSHUB:<code>"; people typing it may add spaces or dashes.
    const code = raw.replace(/^CAMPUSHUB:/i, "").replace(/[\s-]/g, "").toUpperCase();
    const ticket = await Ticket.findOne({ code }).populate("user", "name studentId").lean();
    const counts = async () => ({
      checkedIn: await Ticket.countDocuments({ event: event._id, status: "used" }),
      sold: await Ticket.countDocuments({ event: event._id }),
    });
    if (!ticket) return res.json({ result: "not_found", ...(await counts()) });
    const holder = {
      name: ticket.user?.name ?? "Unknown",
      studentId: ticket.user?.studentId ?? "",
      typeTitle: ticket.typeTitle,
      admits: ticket.admits ?? 1,
    };
    if (String(ticket.event) !== String(event._id)) {
      const other = await Event.findById(ticket.event, { title: 1 }).lean();
      return res.json({ result: "wrong_event", otherEvent: other?.title ?? "another event", ticket: holder, ...(await counts()) });
    }
    if (event.cancelled) return res.json({ result: "cancelled", ticket: holder, ...(await counts()) });
    const used = await Ticket.findOneAndUpdate(
      { _id: ticket._id, status: "valid" },
      { $set: { status: "used", usedAt: new Date(), usedBy: req.user._id } }
    );
    if (used) return res.json({ result: "valid", ticket: holder, ...(await counts()) });
    const again = await Ticket.findById(ticket._id).populate("usedBy", "name").lean();
    res.json({
      result: "used",
      usedAt: again.usedAt?.toISOString() ?? null,
      usedBy: again.usedBy?.name ?? "",
      ticket: holder,
      ...(await counts()),
    });
  })
);

// Events the signed-in person can scan tickets for, that have not finished long ago.
router.get(
  "/scanning",
  requireAuth,
  asyncHandler(async (req, res) => {
    const since = new Date(Date.now() - 24 * 3600000);
    const events = await Event.find({ scanners: req.user._id, ticketed: true, cancelled: { $ne: true }, eventDate: { $gte: since } }, { title: 1, eventDate: 1, venue: 1 })
      .sort({ eventDate: 1 })
      .lean();
    res.json(events.map((e) => ({ id: String(e._id), title: e.title, eventDate: e.eventDate.toISOString(), venue: e.venue })));
  })
);

// Sales for the club: tickets sold by type, money taken, who has come in, and the scanners.
router.get(
  "/events/:id/summary",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    const club = await Club.findById(event.club, { admins: 1, members: 1, name: 1 }).lean();
    assertCanManage(req.user, club);
    await releaseExpired({ event: event._id });
    const [tickets, pending, scanners, members] = await Promise.all([
      Ticket.find({ event: event._id }).sort({ createdAt: -1 }).populate("user", "name email studentId").lean(),
      Order.aggregate([
        { $match: { event: event._id, status: "pending" } },
        { $group: { _id: null, n: { $sum: { $ifNull: ["$people", "$quantity"] } } } },
      ]),
      User.find({ _id: { $in: event.scanners ?? [] } }, { name: 1, email: 1 }).lean(),
      User.find({ _id: { $in: club.members } }, { name: 1, email: 1 }).sort({ name: 1 }).lean(),
    ]);
    // Every type on sale, even unsold ones, then any no longer sold that still have tickets.
    const row = (title, admits, limit = null, left = null) => ({ title, admits, limit, left, sold: 0, people: 0, revenue: 0, checkedIn: 0 });
    const byType = new Map(
      event.ticketTypes.map((t) => [
        t.title,
        row(t.title, t.admits ?? 1, t.limit ?? null, t.limit ? Math.max(t.limit - (t.taken ?? 0), 0) : null),
      ])
    );
    for (const t of tickets) {
      const r = byType.get(t.typeTitle) ?? row(t.typeTitle, t.admits ?? 1);
      r.sold += 1;
      r.people += t.admits ?? 1;
      r.revenue += t.price;
      if (t.status === "used") r.checkedIn += 1;
      byType.set(t.typeTitle, r);
    }
    const person = (u) => ({ id: String(u._id), name: u.name, email: u.email });
    res.json({
      capacity: event.capacity,
      available: event.seatsLeft,
      held: pending[0]?.n ?? 0,
      sold: tickets.length,
      people: tickets.reduce((n, t) => n + (t.admits ?? 1), 0),
      peopleIn: tickets.filter((t) => t.status === "used").reduce((n, t) => n + (t.admits ?? 1), 0),
      revenue: Math.round(tickets.reduce((s, t) => s + t.price, 0) * 100) / 100,
      checkedIn: tickets.filter((t) => t.status === "used").length,
      types: [...byType.values()],
      tickets: tickets.map((t) => ({
        id: String(t._id),
        code: t.code,
        typeTitle: t.typeTitle,
        price: t.price,
        admits: t.admits ?? 1,
        status: t.status,
        usedAt: t.usedAt?.toISOString() ?? null,
        holder: t.user ? { name: t.user.name, email: t.user.email, studentId: t.user.studentId ?? "" } : null,
        boughtAt: t.createdAt.toISOString(),
      })),
      scanners: scanners.map(person),
      members: members.filter((m) => !(club.admins ?? []).some((a) => String(a) === String(m._id))).map(person),
    });
  })
);

// The club's admins choose members who may scan tickets at the door.
router.put(
  "/events/:id/scanners",
  requireRole("CLUB_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const event = await findEventOr404(req.params.id);
    const club = await Club.findById(event.club, { admins: 1, members: 1, name: 1 }).lean();
    assertRunsClub(req.user, club);
    const { userIds } = parse(scannersSchema, req.body);
    const wanted = [...new Set(userIds)];
    const members = new Set(club.members.map(String));
    if (wanted.some((id) => !members.has(id))) throw new HttpError(400, "Scanners must be members of the club");
    const before = new Set((event.scanners ?? []).map(String));
    await Event.updateOne({ _id: event._id }, { $set: { scanners: wanted } });
    await notifySafely(
      wanted.filter((id) => !before.has(id)),
      {
        type: "scanner_added",
        title: `You can scan tickets for ${event.title}`,
        body: `${club.name} asked you to check tickets at the door. Open the scanner on the day.`,
        link: `/scan/${event._id}`,
      }
    );
    res.json({ scannerIds: wanted });
  })
);

export default router;
