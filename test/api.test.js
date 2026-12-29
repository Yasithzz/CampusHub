// Integration tests: they run the real Express app against a real MongoDB.
// SAFETY: the test database is wiped, so MONGODB_TEST_URI must point to a throw-away
// database whose name contains "test" (e.g. mongodb://localhost:27017/campushub_test).
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

const testUri = process.env.MONGODB_TEST_URI;
if (!testUri || !/test/i.test(new URL(testUri.replace("mongodb+srv://", "https://").replace("mongodb://", "http://")).pathname)) {
  console.error("Set MONGODB_TEST_URI to a database whose name contains 'test'. Tests wipe it.");
  process.exit(1);
}
process.env.MONGODB_URI = testUri;
process.env.JWT_SECRET ||= "test-secret-test-secret-test-secret";
// Never send real email from tests: with no SMTP account, mail stays in the outbox.
process.env.SMTP_USER = "";
process.env.SMTP_PASS = "";

const { default: app } = await import("../server/app.js");
const { connectDB, upgradeData } = await import("../server/db.js");
const { default: User } = await import("../server/models/User.js");
const { default: Club } = await import("../server/models/Club.js");
const { default: Notification } = await import("../server/models/Notification.js");
const { default: Event } = await import("../server/models/Event.js");
const { default: Registration } = await import("../server/models/Registration.js");
const { default: Order } = await import("../server/models/Order.js");
const { default: Ticket } = await import("../server/models/Ticket.js");
const { default: PasswordReset } = await import("../server/models/PasswordReset.js");
const { default: Album } = await import("../server/models/Album.js");
const { default: AlbumLike } = await import("../server/models/AlbumLike.js");
const { default: AlbumComment } = await import("../server/models/AlbumComment.js");
const { outbox } = await import("../server/mail.js");

let server;
let base;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* no body */
  }
  return { status: res.status, data };
}

/** Asks to join a club, and has one of its admins approve the request. */
async function joinClub(token, clubId, adminToken) {
  await call("POST", `/api/clubs/${clubId}/join`, { token });
  const me = (await call("GET", "/api/me", { token })).data;
  const res = await call("POST", `/api/clubs/${clubId}/requests/${me.id}/approve`, { token: adminToken });
  assert.equal(res.status, 204);
}

const login = async (email, password) => (await call("POST", "/api/auth/login", { body: { email, password } })).data;
const futureDate = (days) => new Date(Date.now() + days * 86400000).toISOString();

// The smallest bytes that look like a JPEG to the server's file type check.
const FAKE_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);

async function uploadImage(token, bytes = FAKE_JPEG, type = "image/jpeg") {
  const res = await fetch(`${base}/api/images`, {
    method: "POST",
    headers: { "Content-Type": type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: bytes,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* no body */
  }
  return { status: res.status, data };
}

before(async () => {
  await connectDB();
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), Club.init(), Event.init(), Registration.init(), Notification.init()]);

  const hash = await bcrypt.hash("Passw0rd!", 4);
  await User.create({ name: "Root", email: "root@test.lk", password: hash, role: "SUPER_ADMIN" });
  await User.create({ name: "Admin One", email: "admin1@test.lk", password: hash, role: "CLUB_ADMIN" });
  await User.create({ name: "Admin Two", email: "admin2@test.lk", password: hash, role: "CLUB_ADMIN" });

  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await mongoose.disconnect();
});

describe("CampusHub API", () => {
  const ctx = {};

  it("health check works without auth", async () => {
    const { status, data } = await call("GET", "/api/health");
    assert.equal(status, 200);
    assert.equal(data.status, "ok");
  });

  it("registers a student, rejects duplicates and bad input", async () => {
    const ok = await call("POST", "/api/auth/register", {
      body: { name: "Kasun", studentId: " it21/000001 ", email: "Kasun@Test.lk", password: "secret1" },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.user.studentId, "IT21/000001");
    assert.equal(ok.data.user.role, "STUDENT");
    assert.equal(ok.data.user.email, "kasun@test.lk");
    ctx.kasun = ok.data;

    const dup = await call("POST", "/api/auth/register", {
      body: { name: "Kasun", studentId: "IT99", email: "kasun@test.lk", password: "secret1" },
    });
    assert.equal(dup.status, 409);

    const dupId = await call("POST", "/api/auth/register", {
      body: { name: "Other", studentId: "it21/000001", email: "other@test.lk", password: "secret1" },
    });
    assert.equal(dupId.status, 409);
    assert.equal(dupId.data.message, "That student ID is already registered");

    const noId = await call("POST", "/api/auth/register", {
      body: { name: "Other", email: "other@test.lk", password: "secret1" },
    });
    assert.equal(noId.status, 400);
    assert.equal(noId.data.message, "Student ID is required");

    for (const bad of ["IT 2104", "IT-2104", "<b>1</b>"]) {
      const res = await call("POST", "/api/auth/register", {
        body: { name: "Other", studentId: bad, email: "other@test.lk", password: "secret1" },
      });
      assert.equal(res.status, 400, bad);
      assert.match(res.data.message, /letters, numbers and \//);
    }

    const bad = await call("POST", "/api/auth/register", { body: { name: "X", email: "nope", password: "123" } });
    assert.equal(bad.status, 400);
  });

  it("logs in, rejects a wrong password, and returns /me", async () => {
    const wrong = await call("POST", "/api/auth/login", { body: { email: "kasun@test.lk", password: "wrong" } });
    assert.equal(wrong.status, 401);

    const session = await login("kasun@test.lk", "secret1");
    assert.ok(session.token);
    const me = await call("GET", "/api/me", { token: session.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.email, "kasun@test.lk");

    assert.equal((await call("GET", "/api/me")).status, 401);
    assert.equal((await call("GET", "/api/me", { token: "garbage" })).status, 401);
  });

  it("resets a forgotten password with a code sent by email", async () => {
    const email = "forgetful@example.test";
    const reg = await call("POST", "/api/auth/register", { body: { name: "Forgetful Student", studentId: "IT29999999", email, password: "OldPass1!" } });
    assert.equal(reg.status, 201, reg.data?.message);
    const oldToken = reg.data.token;
    const codeIn = () => outbox.filter((m) => m.to === email).at(-1)?.text.match(/\b(\d{6})\b/)?.[1];

    // Unknown emails get the same answer, and no email.
    const before = outbox.length;
    const nobody = await call("POST", "/api/auth/forgot", { body: { email: "nobody@example.test" } });
    assert.equal(nobody.status, 200);
    assert.equal(outbox.length, before);

    assert.equal((await call("POST", "/api/auth/forgot", { body: { email: email.toUpperCase() } })).status, 200);
    const code = codeIn();
    assert.match(code, /^\d{6}$/);
    assert.notEqual((await PasswordReset.findOne({})).codeHash, code, "the code is stored hashed");
    await call("POST", "/api/auth/forgot", { body: { email } });
    assert.equal(codeIn(), code, "no second email within a minute");

    const verify = (c) => call("POST", "/api/auth/forgot/verify", { body: { email, code: c } });
    const wrong = code === "000000" ? "111111" : "000000";
    assert.equal((await verify("12ab")).status, 400);
    const miss = await verify(wrong);
    assert.equal(miss.status, 400);
    assert.match(miss.data.message, /4 tries left/);
    const ok = await verify(code);
    assert.equal(ok.status, 200);
    assert.ok(ok.data.resetToken);
    assert.equal((await verify(code)).status, 400, "a code works once");

    const reset = (body) => call("POST", "/api/auth/forgot/reset", { body: { email, ...body } });
    assert.equal((await reset({ resetToken: "x".repeat(32), newPassword: "NewPass1!" })).status, 400);
    assert.equal((await reset({ resetToken: ok.data.resetToken, newPassword: "abc" })).status, 400, "password rules apply");
    const done = await reset({ resetToken: ok.data.resetToken, newPassword: "NewPass1!" });
    assert.equal(done.status, 200, done.data?.message);
    assert.ok(done.data.token);
    assert.equal((await reset({ resetToken: ok.data.resetToken, newPassword: "Other1!!" })).status, 400, "the reset is used up");
    assert.equal((await call("GET", "/api/me", { token: oldToken })).status, 401, "old logins end");
    assert.equal((await call("POST", "/api/auth/login", { body: { email, password: "OldPass1!" } })).status, 401);
    assert.equal((await call("POST", "/api/auth/login", { body: { email, password: "NewPass1!" } })).status, 200);

    // Five wrong codes and the code stops working, even the right one.
    await PasswordReset.updateMany({}, { $set: { sentAt: new Date(0) } });
    await call("POST", "/api/auth/forgot", { body: { email } });
    const second = codeIn();
    const other = second === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) await verify(other);
    assert.match((await verify(other)).data.message, /Too many wrong codes/);
    assert.equal((await verify(second)).status, 400);
    await User.deleteOne({ email });
  });

  it("only super admins create clubs, then choose the club's admins", async () => {
    const student = ctx.kasun.token;
    assert.equal((await call("POST", "/api/clubs", { body: { name: "Chess" } })).status, 401);
    assert.equal((await call("POST", "/api/clubs", { token: student, body: { name: "Chess" } })).status, 403);

    const admin1 = await login("admin1@test.lk", "Passw0rd!");
    ctx.admin1 = admin1.token;
    ctx.admin1Id = admin1.user.id;
    ctx.admin2 = (await login("admin2@test.lk", "Passw0rd!")).token;
    ctx.root = (await login("root@test.lk", "Passw0rd!")).token;

    ctx.img = (await uploadImage(ctx.admin1)).data.id;
    ctx.clubBody = { description: "Weekly games and friendly tournaments", contactEmail: "chess@test.lk", coverImageId: ctx.img };

    const byClubAdmin = await call("POST", "/api/clubs", { token: ctx.admin1, body: { name: "Chess Club", ...ctx.clubBody } });
    assert.equal(byClubAdmin.status, 403, "club admins cannot create clubs");

    const club = await call("POST", "/api/clubs", { token: ctx.root, body: { name: "Chess Club", ...ctx.clubBody } });
    assert.equal(club.status, 201);
    assert.equal(club.data.memberCount, 0);
    assert.deepEqual(club.data.adminIds, []);

    const noAdmin = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Too early", eventDate: futureDate(3), venue: "Hall", capacity: 5, imageId: ctx.img, clubId: club.data.id },
    });
    assert.equal(noAdmin.status, 403, "not an admin of this club yet");

    const addUrl = `/api/clubs/${club.data.id}/admins`;
    assert.equal((await call("POST", addUrl, { token: ctx.admin1, body: { userId: ctx.admin1Id } })).status, 403);
    const added = await call("POST", addUrl, { token: ctx.root, body: { userId: ctx.admin1Id } });
    assert.equal(added.status, 200);
    assert.deepEqual(added.data.adminIds, [ctx.admin1Id]);
    assert.deepEqual(added.data.admins, [{ id: ctx.admin1Id, name: "Admin One", avatarId: null }]);
    assert.equal(added.data.memberCount, 1, "admins are members too");
    ctx.club = added.data;

    const dup = await call("POST", "/api/clubs", { token: ctx.root, body: { name: "chess club", ...ctx.clubBody } });
    assert.equal(dup.status, 409);
  });

  it("creates, lists, searches and fetches events", async () => {
    const created = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: {
        title: "Beginner tournament",
        description: "Bring a board",
        eventDate: futureDate(3),
        venue: "Library Hall",
        capacity: 1,
        imageId: ctx.img,
        clubId: ctx.club.id,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.registeredCount, 0);
    assert.equal(created.data.clubName, "Chess Club");
    ctx.event = created.data;

    const bad = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "", eventDate: "not-a-date", venue: "x", capacity: 0, clubId: ctx.club.id },
    });
    assert.equal(bad.status, 400);

    const list = await call("GET", "/api/events");
    assert.equal(list.data.length, 1);
    assert.equal((await call("GET", "/api/events?q=tournament")).data.length, 1);
    assert.equal((await call("GET", "/api/events?q=nothing-matches")).data.length, 0);
    assert.equal((await call("GET", `/api/events?clubId=${ctx.club.id}`)).data.length, 1);
    assert.equal((await call("GET", "/api/events?clubId=000000000000000000000000")).data.length, 0);
    assert.equal((await call("GET", `/api/events/${ctx.event.id}`)).status, 200);
    assert.equal((await call("GET", "/api/events/not-an-id")).status, 404);
  });

  it("another club's admin cannot manage this club's events", async () => {
    const edit = await call("PUT", `/api/events/${ctx.event.id}`, {
      token: ctx.admin2,
      body: { title: "Hijack", eventDate: futureDate(2), venue: "x", capacity: 5, clubId: ctx.club.id },
    });
    assert.equal(edit.status, 403);
    assert.equal((await call("DELETE", `/api/events/${ctx.event.id}`, { token: ctx.admin2 })).status, 403);
  });

  it("registers for an event, enforces seats and duplicates, and frees seats", async () => {
    const reg = await call("POST", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token });
    assert.equal(reg.status, 204);

    const again = await call("POST", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token });
    assert.equal(again.status, 409);

    const nimal = (
      await call("POST", "/api/auth/register", { body: { name: "Nimal", studentId: "IT21000002", email: "nimal@test.lk", password: "secret1" } })
    ).data;
    const full = await call("POST", `/api/events/${ctx.event.id}/register`, { token: nimal.token });
    assert.equal(full.status, 409);
    assert.match(full.data.message, /full/i);

    const filled = (await call("GET", `/api/events/${ctx.event.id}`)).data;
    assert.equal(filled.registeredCount, 1);
    assert.equal(filled.full, true);
    assert.equal(filled.registrationOpen, false, "a full event closes registration by itself");
    const extend = await call("PUT", `/api/events/${ctx.event.id}/registration`, {
      token: ctx.admin1,
      body: { registrationDeadline: futureDate(1) },
    });
    assert.equal(extend.status, 400, "extending cannot reopen a full event");
    assert.match(extend.data.message, /full/);

    const mine = await call("GET", "/api/me/events", { token: ctx.kasun.token });
    assert.equal(mine.data.length, 1);
    assert.equal(mine.data[0].id, ctx.event.id);

    assert.equal((await call("DELETE", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token })).status, 204);
    assert.equal((await call("DELETE", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token })).status, 404);
    const freed = (await call("GET", `/api/events/${ctx.event.id}`)).data;
    assert.equal(freed.registeredCount, 0);
    assert.equal(freed.registrationOpen, true, "a cancelled place opens registration again");

    assert.equal((await call("POST", `/api/events/${ctx.event.id}/register`, { token: nimal.token })).status, 204);
    ctx.nimal = nimal;
  });

  it("two people racing for the last seat: exactly one wins", async () => {
    const created = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Last seat", eventDate: futureDate(4), venue: "Hall", capacity: 1, imageId: ctx.img, clubId: ctx.club.id },
    });
    const results = await Promise.all([
      call("POST", `/api/events/${created.data.id}/register`, { token: ctx.kasun.token }),
      call("POST", `/api/events/${created.data.id}/register`, { token: ctx.nimal.token }),
    ]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [204, 409]);
    assert.equal((await call("GET", `/api/events/${created.data.id}`)).data.registeredCount, 1);
  });

  it("registrations for past events are rejected", async () => {
    const past = await Event.create({
      title: "Old event",
      eventDate: new Date(Date.now() - 86400000),
      venue: "Hall",
      capacity: 5,
      seatsLeft: 5,
      club: ctx.club.id,
    });
    const res = await call("POST", `/api/events/${past._id}/register`, { token: ctx.kasun.token });
    assert.equal(res.status, 400);
  });

  it("club admin sees attendees, students do not", async () => {
    const attendees = await call("GET", `/api/me/managed/events/${ctx.event.id}/registrations`, { token: ctx.admin1 });
    assert.equal(attendees.status, 200);
    assert.equal(attendees.data.list.length, 1);
    assert.equal(attendees.data.list[0].email, "nimal@test.lk");

    const student = await call("GET", `/api/me/managed/events/${ctx.event.id}/registrations`, { token: ctx.kasun.token });
    assert.equal(student.status, 403);
    const other = await call("GET", `/api/me/managed/events/${ctx.event.id}/registrations`, { token: ctx.admin2 });
    assert.equal(other.status, 403);
  });

  it("seat count cannot drop below the number already registered", async () => {
    const tooLow = await call("PUT", `/api/events/${ctx.event.id}`, {
      token: ctx.admin1,
      body: { title: "Beginner tournament", eventDate: futureDate(3), venue: "Library Hall", capacity: 1, clubId: ctx.club.id },
    });
    assert.equal(tooLow.status, 200); // 1 registered, capacity 1 is fine

    const grow = await call("PUT", `/api/events/${ctx.event.id}`, {
      token: ctx.admin1,
      body: { title: "Beginner tournament (updated)", eventDate: futureDate(3), venue: "Library Hall", capacity: 10, clubId: ctx.club.id },
    });
    assert.equal(grow.status, 200);
    assert.equal(grow.data.capacity, 10);
    assert.equal(grow.data.registeredCount, 1);

    const shrink = await call("PUT", `/api/events/${ctx.event.id}`, {
      token: ctx.admin1,
      body: { title: "x", eventDate: futureDate(3), venue: "x", capacity: 1, clubId: ctx.club.id },
    });
    assert.equal(shrink.status, 200);

    const impossible = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Tiny", eventDate: futureDate(6), venue: "Room", capacity: 2, imageId: ctx.img, clubId: ctx.club.id },
    });
    await call("POST", `/api/events/${impossible.data.id}/register`, { token: ctx.kasun.token });
    await call("POST", `/api/events/${impossible.data.id}/register`, { token: ctx.nimal.token });
    const below = await call("PUT", `/api/events/${impossible.data.id}`, {
      token: ctx.admin1,
      body: { title: "Tiny", eventDate: futureDate(6), venue: "Room", capacity: 1, clubId: ctx.club.id },
    });
    assert.equal(below.status, 400);
  });

  it("students ask to join, a club admin approves, and they can leave", async () => {
    const join = (token = ctx.kasun.token) => call("POST", `/api/clubs/${ctx.club.id}/join`, { token });
    const requests = (token = ctx.admin1) => call("GET", `/api/clubs/${ctx.club.id}/requests`, { token });
    const decide = (decision, token = ctx.admin1) =>
      call("POST", `/api/clubs/${ctx.club.id}/requests/${ctx.kasun.user.id}/${decision}`, { token });
    const chess = async () => (await call("GET", "/api/clubs", { token: ctx.kasun.token })).data[0];

    assert.equal((await call("POST", `/api/clubs/${ctx.club.id}/join`)).status, 401);
    const asked = await join();
    assert.equal(asked.status, 202);
    assert.equal(asked.data.status, "requested");
    assert.equal((await join()).status, 202, "asking twice is harmless");
    let club = await chess();
    assert.equal(club.member, false, "not a member until approved");
    assert.equal(club.requested, true);
    assert.equal(club.memberCount, 1);
    assert.equal(club.requestCount, 0, "students do not see the waiting list");

    const waiting = await requests();
    assert.deepEqual(waiting.data.map((r) => r.name), [ctx.kasun.user.name]);
    assert.equal((await call("GET", "/api/me/managed/clubs", { token: ctx.admin1 })).data[0].requestCount, 1);
    assert.equal((await requests(ctx.kasun.token)).status, 403);
    assert.equal((await requests(ctx.root)).status, 200, "super admins can look");
    assert.equal((await decide("approve", ctx.root)).status, 403, "only the club's admins decide");
    assert.equal((await decide("approve", ctx.admin2)).status, 403);
    const asks = (await call("GET", "/api/me/notifications", { token: ctx.admin1 })).data.list;
    assert.ok(asks.some((n) => n.type === "join_request" && n.title.includes(ctx.kasun.user.name)), "the club's admins are told");

    // Declined: not a member, and told so.
    assert.equal((await decide("decline")).status, 204);
    assert.equal((await decide("decline")).status, 404, "already handled");
    club = await chess();
    assert.equal(club.member, false);
    assert.equal(club.requested, false);
    let mine = (await call("GET", "/api/me/notifications", { token: ctx.kasun.token })).data.list;
    assert.equal(mine[0].type, "join_declined");

    // Taking back a request.
    await join();
    assert.equal((await call("DELETE", `/api/clubs/${ctx.club.id}/join`, { token: ctx.kasun.token })).status, 204);
    assert.equal((await chess()).requested, false);
    assert.deepEqual((await requests()).data, []);

    // Approved: now a member.
    await join();
    assert.equal((await decide("approve")).status, 204);
    mine = (await call("GET", "/api/me/notifications", { token: ctx.kasun.token })).data.list;
    assert.equal(mine[0].type, "join_approved");
    assert.equal((await join()).data.status, "member");

    let clubs = await call("GET", "/api/clubs", { token: ctx.kasun.token });
    assert.equal(clubs.data[0].memberCount, 2); // admin + kasun
    assert.equal(clubs.data[0].member, true);
    assert.equal((await call("GET", "/api/clubs")).data[0].member, false);
    assert.equal((await call("GET", "/api/me/clubs", { token: ctx.kasun.token })).data.length, 1);

    assert.equal((await call("DELETE", `/api/clubs/${ctx.club.id}/join`, { token: ctx.kasun.token })).status, 204);
    clubs = await call("GET", "/api/clubs", { token: ctx.kasun.token });
    assert.equal(clubs.data[0].member, false);
  });

  it("managed clubs: admins see their own, super admin sees all", async () => {
    assert.equal((await call("GET", "/api/me/managed/clubs", { token: ctx.admin1 })).data.length, 1);
    assert.equal((await call("GET", "/api/me/managed/clubs", { token: ctx.admin2 })).data.length, 0);
    assert.equal((await call("GET", "/api/me/managed/clubs", { token: ctx.kasun.token })).status, 403);
    assert.equal((await call("GET", "/api/me/managed/clubs", { token: ctx.root })).data.length, 1);
  });

  it("super admin manages roles; others cannot", async () => {
    assert.equal((await call("GET", "/api/admin/users", { token: ctx.kasun.token })).status, 403);
    assert.equal((await call("GET", "/api/admin/users")).status, 401);

    const users = await call("GET", "/api/admin/users", { token: ctx.root });
    assert.equal(users.status, 200);
    const kasun = users.data.find((u) => u.email === "kasun@test.lk");
    const root = users.data.find((u) => u.email === "root@test.lk");

    const setRole = (body) => call("PUT", `/api/admin/users/${kasun.id}/role`, { token: ctx.root, body });
    const noClubs = await setRole({ role: "CLUB_ADMIN" });
    assert.equal(noClubs.status, 400, "a club admin must be given clubs");
    assert.match(noClubs.data.message, /Choose at least one club/);
    assert.equal((await setRole({ role: "CLUB_ADMIN", clubIds: ["000000000000000000000000"] })).status, 404);
    assert.deepEqual(users.data.find((u) => u.email === "admin1@test.lk").adminOf, [{ id: ctx.club.id, name: "Chess Club" }]);

    // Choosing Club admin together with the club makes them that club's admin.
    const made = await setRole({ role: "CLUB_ADMIN", clubIds: [ctx.club.id] });
    assert.equal(made.status, 200);
    assert.equal(made.data.role, "CLUB_ADMIN");
    let after = (await call("GET", "/api/admin/users", { token: ctx.root })).data;
    assert.deepEqual(after.find((u) => u.id === kasun.id).adminOf, [{ id: ctx.club.id, name: "Chess Club" }]);
    const managed = await call("GET", "/api/me/managed/clubs", { token: ctx.kasun.token });
    assert.deepEqual(managed.data.map((c) => c.id), [ctx.club.id]);

    // Back to student: no longer an admin of any club.
    assert.equal((await setRole({ role: "STUDENT" })).status, 200);
    after = (await call("GET", "/api/admin/users", { token: ctx.root })).data;
    assert.deepEqual(after.find((u) => u.id === kasun.id).adminOf, []);
    assert.equal((await call("DELETE", `/api/clubs/${ctx.club.id}/join`, { token: ctx.kasun.token })).status, 204);

    assert.equal((await call("PUT", `/api/admin/users/${root.id}/role`, { token: ctx.root, body: { role: "STUDENT" } })).status, 400);
    assert.equal((await call("PUT", `/api/admin/users/${kasun.id}/role`, { token: ctx.root, body: { role: "KING" } })).status, 400);
  });

  it("uploads and serves images; only club admins can upload, only real images accepted", async () => {
    assert.equal((await uploadImage(null)).status, 401);
    assert.equal((await uploadImage(ctx.nimal.token)).status, 403);
    const fake = await uploadImage(ctx.admin1, Buffer.from("<svg onload=alert(1)></svg> padding"), "image/svg+xml");
    assert.equal(fake.status, 400);

    const res = await fetch(`${base}/api/images/${ctx.img}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    assert.equal((await call("GET", "/api/images/000000000000000000000000")).status, 404);
  });

  it("new clubs need a description, contact email and cover image", async () => {
    const missing = await call("POST", "/api/clubs", { token: ctx.root, body: { name: "Film Club" } });
    assert.equal(missing.status, 400);
    const badImage = await call("POST", "/api/clubs", {
      token: ctx.root,
      body: { name: "Film Club", ...ctx.clubBody, coverImageId: "000000000000000000000000" },
    });
    assert.equal(badImage.status, 400);
  });

  it("club admins edit only their own club and manage its gallery", async () => {
    const edit = await call("PUT", `/api/clubs/${ctx.club.id}`, {
      token: ctx.admin1,
      body: { name: "Chess Club", description: "Updated description text", contactEmail: "new@test.lk" },
    });
    assert.equal(edit.status, 200);
    assert.equal(edit.data.contactEmail, "new@test.lk");
    assert.equal(edit.data.coverImageId, ctx.img);

    const other = await call("PUT", `/api/clubs/${ctx.club.id}`, {
      token: ctx.admin2,
      body: { name: "Hijacked", description: "Not my club at all", contactEmail: "x@test.lk" },
    });
    assert.equal(other.status, 403);

    const photo = (await uploadImage(ctx.admin1)).data.id;
    const added = await call("POST", `/api/clubs/${ctx.club.id}/gallery`, {
      token: ctx.admin1,
      body: { imageId: photo, caption: "Finals", eventId: ctx.event.id },
    });
    assert.equal(added.status, 201);
    assert.equal(added.data.gallery.length, 1);
    assert.equal(added.data.gallery[0].eventTitle, "x");

    const notMine = await call("POST", `/api/clubs/${ctx.club.id}/gallery`, { token: ctx.admin2, body: { imageId: photo } });
    assert.equal(notMine.status, 403);

    const itemId = added.data.gallery[0].id;
    assert.equal((await call("DELETE", `/api/clubs/${ctx.club.id}/gallery/${itemId}`, { token: ctx.admin2 })).status, 403);
    assert.equal((await call("DELETE", `/api/clubs/${ctx.club.id}/gallery/${itemId}`, { token: ctx.admin1 })).status, 204);
    assert.equal((await call("GET", `/api/clubs/${ctx.club.id}`)).data.gallery.length, 0);
    assert.equal((await fetch(`${base}/api/images/${photo}`)).status, 404);
  });

  it("asks event questions and stores the answers", async () => {
    const created = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: {
        title: "Workshop with questions",
        eventDate: futureDate(8),
        venue: "Lab 1",
        capacity: 10,
        imageId: ctx.img,
        clubId: ctx.club.id,
        fields: [
          { label: "Student ID", type: "text", required: true },
          { label: "T-shirt size", type: "select", required: true, options: ["S", "M", "L"] },
          { label: "Phone", type: "phone" },
        ],
      },
    });
    assert.equal(created.status, 201);
    const [idField, sizeField] = created.data.fields;
    const url = `/api/events/${created.data.id}/register`;

    // An account made before student IDs were collected at sign-up.
    await User.create({ name: "Old Account", email: "old@test.lk", password: await bcrypt.hash("secret1", 4) });
    const old = await login("old@test.lk", "secret1");
    assert.equal(old.user.studentId, "");

    assert.equal((await call("POST", url, { token: old.token, body: { studentId: "IT21000009", answers: {} } })).status, 400);
    const badChoice = await call("POST", url, {
      token: old.token,
      body: { answers: { [idField.id]: "IT123", [sizeField.id]: "XXL" } },
    });
    assert.equal(badChoice.status, 400);
    const answers = { [idField.id]: "IT123", [sizeField.id]: "M" };
    const noId = await call("POST", url, { token: old.token, body: { answers } });
    assert.equal(noId.status, 400);
    assert.equal(noId.data.message, "Student ID is required");
    for (const bad of ["IT 2104", "IT-2104", "IT_21", "21\\04", "<b>1</b>"]) {
      const res = await call("POST", url, { token: old.token, body: { studentId: bad, answers } });
      assert.equal(res.status, 400, bad);
      assert.match(res.data.message, /letters, numbers and \//);
    }
    const taken = await call("POST", url, { token: old.token, body: { studentId: "it21/000001", answers } });
    assert.equal(taken.status, 409);
    assert.equal(taken.data.message, "That student ID is already registered");
    const ok = await call("POST", url, { token: old.token, body: { studentId: " 2021/cs/045 ", answers } });
    assert.equal(ok.status, 204);
    assert.equal((await call("GET", "/api/me", { token: old.token })).data.studentId, "2021/CS/045");

    const list = await call("GET", `/api/me/managed/events/${created.data.id}/registrations`, { token: ctx.admin1 });
    assert.deepEqual(list.data.columns.map((c) => c.label), ["Student ID", "T-shirt size", "Phone"]);
    assert.equal(list.data.list[0].studentId, "2021/CS/045");

    // The account's own ID is used; a different one sent with the form is ignored.
    const kasunReg = await call("POST", url, { token: ctx.kasun.token, body: { studentId: "FAKE1", answers } });
    assert.equal(kasunReg.status, 204);
    const withKasun = await call("GET", `/api/me/managed/events/${created.data.id}/registrations`, { token: ctx.admin1 });
    assert.equal(withKasun.data.list.find((r) => r.name === "Kasun").studentId, "IT21/000001");
    assert.equal(list.data.list[0].answers[idField.id], "IT123");
    assert.equal(list.data.list[0].answers[sizeField.id], "M");

    const bad = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Bad", eventDate: futureDate(8), venue: "Lab", capacity: 5, imageId: ctx.img, clubId: ctx.club.id,
        fields: [{ label: "Pick", type: "select", options: ["only one"] }] },
    });
    assert.equal(bad.status, 400);
    const noImage = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "No image", eventDate: futureDate(8), venue: "Lab", capacity: 5, clubId: ctx.club.id },
    });
    assert.equal(noImage.status, 400);
  });

  it("registration closes at the deadline and can be extended", async () => {
    const image = (await uploadImage(ctx.admin1)).data.id;
    const pastClose = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Late", eventDate: futureDate(5), registrationDeadline: futureDate(-1), venue: "Hall", capacity: 5, imageId: image, clubId: ctx.club.id },
    });
    assert.equal(pastClose.status, 400, "a new event cannot open with a closing time that already passed");
    assert.match(pastClose.data.message, /already passed/);

    const created = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Deadline test", eventDate: futureDate(10), registrationDeadline: futureDate(5), venue: "Hall",
        capacity: 10, imageId: ctx.img, clubId: ctx.club.id },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.registrationOpen, true);
    const id = created.data.id;
    const windowUrl = `/api/events/${id}/registration`;

    const after = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Bad deadline", eventDate: futureDate(3), registrationDeadline: futureDate(4), venue: "Hall",
        capacity: 10, imageId: ctx.img, clubId: ctx.club.id },
    });
    assert.equal(after.status, 400);

    assert.equal((await call("PUT", windowUrl, { token: ctx.admin2, body: { closeNow: true } })).status, 403);
    const closed = await call("PUT", windowUrl, { token: ctx.admin1, body: { closeNow: true } });
    assert.equal(closed.status, 200);
    assert.equal(closed.data.registrationOpen, false);

    const late = await call("POST", `/api/events/${id}/register`, { token: ctx.nimal.token });
    assert.equal(late.status, 400);
    assert.match(late.data.message, /closed/i);

    assert.equal((await call("PUT", windowUrl, { token: ctx.admin1, body: { registrationDeadline: futureDate(11) } })).status, 400);
    const extended = await call("PUT", windowUrl, { token: ctx.admin1, body: { registrationDeadline: futureDate(7) } });
    assert.equal(extended.status, 200);
    assert.equal(extended.data.registrationOpen, true);
    assert.equal((await call("POST", `/api/events/${id}/register`, { token: ctx.nimal.token })).status, 204);
  });

  it("deleting an event removes its registrations", async () => {
    assert.equal((await call("DELETE", `/api/events/${ctx.event.id}`, { token: ctx.admin1 })).status, 204);
    assert.equal((await call("GET", `/api/events/${ctx.event.id}`)).status, 404);
    assert.equal(await Registration.countDocuments({ event: ctx.event.id }), 0);
  });

  it("account settings: name, email, student ID and password", async () => {
    const signup = await call("POST", "/api/auth/register", {
      body: { name: "Sunil", studentId: "IT30000001", email: "sunil@test.lk", password: "secret1" },
    });
    let token = signup.data.token;
    const put = (path, body, t = token) => call("PUT", `/api/me/${path}`, { token: t, body });
    const profile = { name: "Sunil", email: "sunil@test.lk", studentId: "IT30000001" };

    assert.equal((await put("profile", profile, null)).status, 401);
    const renamed = await put("profile", { ...profile, name: "Sunil Perera" });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.data.name, "Sunil Perera");
    profile.name = "Sunil Perera";

    const noPassword = await put("profile", { ...profile, email: "sunil.p@test.lk" });
    assert.equal(noPassword.status, 400);
    assert.match(noPassword.data.message, /password/i);
    assert.equal((await put("profile", { ...profile, email: "sunil.p@test.lk", currentPassword: "nope" })).status, 400);
    assert.equal((await put("profile", { ...profile, email: "kasun@test.lk", currentPassword: "secret1" })).status, 409);
    const moved = await put("profile", { ...profile, email: "Sunil.P@test.lk", currentPassword: "secret1" });
    assert.equal(moved.status, 200);
    assert.equal(moved.data.email, "sunil.p@test.lk");
    profile.email = "sunil.p@test.lk";

    const noId = await put("profile", { ...profile, studentId: "" });
    assert.equal(noId.status, 400);
    assert.equal(noId.data.message, "Student ID is required");
    assert.equal((await put("profile", { ...profile, studentId: "IT21/000001" })).status, 409);
    assert.equal((await put("profile", { ...profile, studentId: "IT-30" })).status, 400);
    assert.equal((await put("profile", { ...profile, studentId: "it30/2" })).data.studentId, "IT30/2");

    assert.equal((await put("password", { currentPassword: "wrong1", newPassword: "secret2" })).status, 400);
    assert.equal((await put("password", { currentPassword: "secret1", newPassword: "secret1" })).status, 400);
    assert.equal((await put("password", { currentPassword: "secret1", newPassword: "abc" })).status, 400);
    const changed = await put("password", { currentPassword: "secret1", newPassword: "secret2" });
    assert.equal(changed.status, 200);
    assert.equal((await call("GET", "/api/me", { token })).status, 401, "old token stops working");
    token = changed.data.token;
    assert.equal((await call("GET", "/api/me", { token })).status, 200);
    assert.equal((await call("POST", "/api/auth/login", { body: { email: "sunil.p@test.lk", password: "secret1" } })).status, 401);
    assert.ok((await login("sunil.p@test.lk", "secret2")).token);

    const titles = (await call("GET", "/api/me/notifications", { token })).data.list.map((n) => n.title);
    assert.deepEqual(titles, ["Your password was changed", "Your email was changed"]);

    assert.equal((await put("notification-settings", { reminders: "no" })).status, 400);
    const prefs = await put("notification-settings", { reminders: false });
    assert.equal(prefs.status, 200);
    assert.deepEqual(prefs.data.notificationSettings, {
      newEvents: true, eventUpdates: true, registrations: true, reminders: false, clubActivity: true,
    });
    assert.equal((await call("GET", "/api/me", { token })).data.notificationSettings.reminders, false);
  });

  it("sends notifications for events, roles and new clubs", async () => {
    const signup = async (name, studentId) =>
      (await call("POST", "/api/auth/register", {
        body: { name, studentId, email: `${name.toLowerCase()}@test.lk`, password: "secret1" },
      })).data.token;
    const mala = await signup("Mala", "IT40000001");
    const pala = await signup("Pala", "IT40000002");
    const notes = async (token) => (await call("GET", "/api/me/notifications", { token })).data;
    const types = async (token) => (await notes(token)).list.map((n) => n.type);

    for (const t of [mala, pala]) await joinClub(t, ctx.club.id, ctx.admin1);
    await call("PUT", "/api/me/notification-settings", { token: pala, body: { newEvents: false } });

    const image = (await uploadImage(ctx.admin1)).data.id;
    const body = { title: "Robotics night", eventDate: futureDate(6), venue: "Lab 2", capacity: 1, imageId: image, clubId: ctx.club.id };
    const event = (await call("POST", "/api/events", { token: ctx.admin1, body })).data;
    const malaNew = (await notes(mala)).list[0];
    assert.equal(malaNew.type, "new_event");
    assert.equal(malaNew.title, "New event from Chess Club: Robotics night");
    assert.equal(malaNew.link, `/events/${event.id}`);
    assert.equal(malaNew.read, false);
    assert.deepEqual(await types(pala), ["join_approved"], "Pala turned new-event notifications off");
    assert.ok(!(await types(ctx.admin1)).includes("new_event"), "the admin who made it is not told");

    assert.equal((await call("POST", `/api/events/${event.id}/register`, { token: mala })).status, 204);
    assert.deepEqual((await types(mala)).slice(0, 2), ["registered", "new_event"]);
    const full = (await notes(ctx.admin1)).list.find((n) => n.type === "event_full");
    assert.equal(full.title, "Robotics night is full");

    // Same time and place: nobody is told. A new venue: the people registered are told.
    await call("PUT", `/api/events/${event.id}`, { token: ctx.admin1, body: { ...body, description: "Bring a laptop" } });
    assert.equal((await types(mala))[0], "registered");
    await call("PUT", `/api/events/${event.id}`, { token: ctx.admin1, body: { ...body, venue: "Main hall" } });
    const change = (await notes(mala)).list[0];
    assert.equal(change.type, "event_changed");
    assert.equal(change.body, "New venue: Main hall.");

    // More time to register: only members who have not registered yet are told.
    const second = (await call("POST", "/api/events", {
      token: ctx.admin1, body: { ...body, title: "Second night", capacity: 5, registrationDeadline: futureDate(2) },
    })).data;
    await call("PUT", `/api/events/${second.id}/registration`, { token: ctx.admin1, body: { registrationDeadline: futureDate(4) } });
    assert.equal((await types(mala))[0], "registration_extended");
    assert.deepEqual(await types(pala), ["join_approved"], "Pala turned these off too");

    // A reminder appears once for an event starting within a day.
    const soon = (await call("POST", "/api/events", {
      token: ctx.admin1, body: { ...body, title: "Tonight", capacity: 5, eventDate: futureDate(0.5) },
    })).data;
    await call("POST", `/api/events/${soon.id}/register`, { token: mala });
    await notes(mala);
    const reminders = (await notes(mala)).list.filter((n) => n.type === "reminder");
    assert.equal(reminders.length, 1);
    assert.equal(reminders[0].title, "Reminder: Tonight is coming up");

    assert.equal((await call("DELETE", `/api/events/${event.id}`, { token: ctx.admin1 })).status, 204);
    const cancelled = (await notes(mala)).list[0];
    assert.equal(cancelled.type, "event_cancelled");
    assert.equal(cancelled.title, "Robotics night was cancelled");

    // Being made a club admin is always sent; adding the same person again sends nothing.
    const palaId = (await call("GET", "/api/me", { token: pala })).data.id;
    await call("POST", `/api/clubs/${ctx.club.id}/admins`, { token: ctx.root, body: { userId: palaId } });
    await call("POST", `/api/clubs/${ctx.club.id}/admins`, { token: ctx.root, body: { userId: palaId } });
    const made = (await notes(pala)).list.filter((n) => n.type === "club_admin");
    assert.deepEqual(made.map((n) => n.title), ["You are now an admin of Chess Club"]);
    assert.equal(made[0].link, `/manage?club=${ctx.club.id}`);
    await call("DELETE", `/api/clubs/${ctx.club.id}/admins/${palaId}`, { token: ctx.root });
    assert.equal((await notes(pala)).list[0].title, "You are no longer an admin of Chess Club");

    // Reading and clearing, and nobody sees another person's notifications.
    let mine = await notes(mala);
    assert.ok(mine.unread >= 5);
    assert.equal((await call("POST", "/api/me/notifications/read", { token: mala, body: { ids: [mine.list[0].id] } })).status, 204);
    assert.equal((await notes(mala)).unread, mine.unread - 1);
    await call("POST", "/api/me/notifications/read", { token: pala, body: { ids: mine.list.map((n) => n.id) } });
    assert.equal((await notes(mala)).unread, mine.unread - 1, "Pala cannot mark Mala's as read");
    await call("POST", "/api/me/notifications/read", { token: mala });
    mine = await notes(mala);
    assert.equal(mine.unread, 0);
    assert.ok(mine.list.every((n) => n.read));
    assert.equal((await call("DELETE", "/api/me/notifications", { token: mala })).status, 204);
    assert.deepEqual((await notes(mala)).list, [], "a cleared reminder does not come back");
    assert.ok((await notes(pala)).list.length > 0, "clearing one person's list leaves others alone");
  });

  it("clubs can have several admins, chosen and removed by super admins", async () => {
    const cover = (await uploadImage(ctx.root)).data.id;
    const art = (await call("POST", "/api/clubs", { token: ctx.root, body: { ...ctx.clubBody, name: "Art Club", coverImageId: cover } })).data;
    const users = (await call("GET", "/api/admin/users", { token: ctx.root })).data;
    const idOf = (email) => users.find((u) => u.email === email).id;
    const url = `/api/clubs/${art.id}/admins`;

    for (const email of ["admin2@test.lk", "kasun@test.lk"]) {
      assert.equal((await call("POST", url, { token: ctx.root, body: { userId: idOf(email) } })).status, 200);
    }
    const rootAsAdmin = await call("POST", url, { token: ctx.root, body: { userId: idOf("root@test.lk") } });
    assert.equal(rootAsAdmin.status, 400);
    assert.equal((await call("POST", url, { token: ctx.root, body: { userId: "000000000000000000000000" } })).status, 404);
    assert.equal((await call("POST", url, { token: ctx.admin2, body: { userId: idOf("nimal@test.lk") } })).status, 403);

    // The student who was added is now a club admin, and both admins can run the club.
    const kasun = await login("kasun@test.lk", "secret1");
    assert.equal(kasun.user.role, "CLUB_ADMIN");
    const edit = (token) =>
      call("PUT", `/api/clubs/${art.id}`, { token, body: { name: "Art Club", description: "Painting and drawing", contactEmail: "art@test.lk" } });
    assert.equal((await edit(kasun.token)).status, 200);
    assert.equal((await edit(ctx.admin2)).status, 200);
    assert.equal((await edit(ctx.admin1)).status, 403, "admins of another club cannot");
    const managed = (await call("GET", "/api/me/managed/clubs", { token: kasun.token })).data;
    assert.deepEqual(managed.map((c) => c.name), ["Art Club"]);

    // Removing a student's only club makes them a student again.
    const removed = await call("DELETE", `${url}/${idOf("kasun@test.lk")}`, { token: ctx.root });
    assert.deepEqual(removed.data.adminIds, [idOf("admin2@test.lk")]);
    assert.equal((await call("GET", "/api/me", { token: kasun.token })).data.role, "STUDENT");
    assert.equal((await edit(kasun.token)).status, 403);
    assert.equal((await call("DELETE", `${url}/${idOf("kasun@test.lk")}`, { token: ctx.root })).status, 404);

    // Making a club admin a student takes them off every club.
    await call("PUT", `/api/admin/users/${idOf("admin2@test.lk")}/role`, { token: ctx.root, body: { role: "STUDENT" } });
    assert.deepEqual((await call("GET", `/api/clubs/${art.id}`)).data.adminIds, []);
    assert.equal((await edit(ctx.admin2)).status, 403);
  });

  it("features one event per club in the spotlight", async () => {
    const image = (await uploadImage(ctx.admin1)).data.id;
    const make = async (title) =>
      (await call("POST", "/api/events", {
        token: ctx.admin1,
        body: { title, eventDate: futureDate(9), venue: "Hall", capacity: 20, imageId: image, clubId: ctx.club.id },
      })).data;
    const a = await make("Spotlight A");
    const b = await make("Spotlight B");
    const feature = (id, featured, token = ctx.admin1) => call("PUT", `/api/events/${id}/feature`, { token, body: { featured } });

    assert.equal((await feature(a.id, true, ctx.kasun.token)).status, 403);
    assert.equal((await feature(a.id, true, ctx.admin2)).status, 403);
    assert.equal((await feature(a.id, true)).data.featured, true);
    assert.deepEqual((await call("GET", "/api/events?featured=1")).data.map((e) => e.title), ["Spotlight A"]);
    await feature(b.id, true);
    assert.deepEqual((await call("GET", "/api/events?featured=1")).data.map((e) => e.title), ["Spotlight B"], "one per club");
    await feature(b.id, false);
    assert.deepEqual((await call("GET", "/api/events?featured=1")).data, []);

    const past = await Event.create({ title: "Old", eventDate: new Date(Date.now() - 86400000), venue: "x", capacity: 5, seatsLeft: 5, club: ctx.club.id });
    assert.equal((await feature(String(past._id), true)).status, 400);
  });

  it("ranks clubs by points", async () => {
    const all = await call("GET", "/api/clubs/rankings?period=all");
    assert.equal(all.status, 200);
    assert.equal(all.data.period, "all");
    assert.deepEqual(all.data.points, { event: 10, registration: 2, photo: 1, member: 1 });
    const chess = all.data.list.find((r) => r.club.name === "Chess Club");
    const club = await Club.findOne({ name: "Chess Club" }).lean();
    assert.equal(chess.events, await Event.countDocuments({ club: club._id }));
    const eventIds = (await Event.find({ club: club._id }, { _id: 1 }).lean()).map((e) => e._id);
    assert.equal(chess.registrations, await Registration.countDocuments({ event: { $in: eventIds } }));
    assert.equal(chess.members, club.members.length);
    assert.equal(chess.points, chess.events * 10 + chess.registrations * 2 + chess.photos + chess.members);
    assert.equal(all.data.list[0].rank, 1);
    for (let i = 1; i < all.data.list.length; i++) {
      assert.ok(all.data.list[i - 1].points >= all.data.list[i].points, "sorted by points");
    }

    const month = await call("GET", "/api/clubs/rankings?period=bogus");
    assert.equal(month.data.period, "month");
    assert.ok(month.data.since);
    const chessMonth = month.data.list.find((r) => r.club.name === "Chess Club");
    assert.ok(chessMonth.points <= chess.points);
  });

  it("moves clubs from one admin to a list of admins", async () => {
    const adminId = new mongoose.Types.ObjectId();
    const { insertedId } = await Club.collection.insertOne({ name: "Old Club", nameLower: "old club", admin: adminId, members: [] });
    await upgradeData(mongoose.connection.db);
    await upgradeData(mongoose.connection.db);
    const club = await Club.collection.findOne({ _id: insertedId });
    assert.equal(club.admin, undefined);
    assert.deepEqual(club.admins.map(String), [String(adminId)]);
    await Club.collection.deleteOne({ _id: insertedId });
  });

  it("super admins look after clubs but do not run their events or join them", async () => {
    const image = (await uploadImage(ctx.admin1)).data.id;
    const body = { title: "Admin Night", eventDate: futureDate(6), venue: "Hall", capacity: 10, imageId: image, clubId: ctx.club.id };
    assert.equal((await call("POST", "/api/events", { token: ctx.root, body })).status, 403, "super admins do not create events");
    const event = (await call("POST", "/api/events", { token: ctx.admin1, body })).data;

    assert.equal((await call("PUT", `/api/events/${event.id}`, { token: ctx.root, body })).status, 403);
    assert.equal((await call("PUT", `/api/events/${event.id}/feature`, { token: ctx.root, body: { featured: true } })).status, 403);
    const photo = (await uploadImage(ctx.root)).data.id;
    assert.equal((await call("POST", `/api/clubs/${ctx.club.id}/gallery`, { token: ctx.root, body: { imageId: photo } })).status, 403);
    assert.equal((await call("POST", `/api/clubs/${ctx.club.id}/join`, { token: ctx.root })).status, 400);
    assert.equal((await call("POST", `/api/events/${event.id}/register`, { token: ctx.root, body: {} })).status, 403);

    // They can still see who registered, and remove an event that breaks the rules.
    assert.equal((await call("POST", `/api/events/${event.id}/register`, { token: ctx.nimal.token, body: {} })).status, 204);
    assert.equal((await call("GET", `/api/me/managed/events/${event.id}/registrations`, { token: ctx.root })).data.list.length, 1);
    assert.equal((await call("DELETE", `/api/events/${event.id}`, { token: ctx.root })).status, 204);
    const told = (await call("GET", "/api/me/notifications", { token: ctx.nimal.token })).data.list[0];
    assert.equal(told.type, "event_cancelled");
    assert.match(told.body, /CampusHub admin/);

    // Super admins who were members before are taken off the member lists.
    const root = await User.findOne({ email: "root@test.lk" });
    await Club.updateOne({ _id: ctx.club.id }, { $addToSet: { members: root._id } });
    await upgradeData(mongoose.connection.db);
    assert.equal(await Club.exists({ _id: ctx.club.id, members: root._id }), null);
  });

  it("club admins see and remove their club's members", async () => {
    const url = `/api/clubs/${ctx.club.id}/members`;
    await joinClub(ctx.nimal.token, ctx.club.id, ctx.admin1);
    const list = await call("GET", url, { token: ctx.admin1 });
    assert.equal(list.status, 200);
    const nimal = list.data.find((m) => m.name === ctx.nimal.user.name);
    assert.ok(nimal);
    assert.equal(nimal.admin, false);
    assert.equal(typeof nimal.registrations, "number");
    assert.equal(list.data.find((m) => m.name === "Admin One").admin, true);

    assert.equal((await call("GET", url, { token: ctx.kasun.token })).status, 403, "students cannot");
    assert.equal((await call("GET", url, { token: ctx.root })).status, 200, "super admins can");

    const admin1 = list.data.find((m) => m.name === "Admin One");
    assert.equal((await call("DELETE", `${url}/${admin1.id}`, { token: ctx.admin1 })).status, 400, "admins are removed by a super admin");
    assert.equal((await call("DELETE", `/api/clubs/${ctx.club.id}/join`, { token: ctx.admin1 })).status, 400, "an admin cannot leave their own club");
    assert.equal((await call("DELETE", `${url}/${nimal.id}`, { token: ctx.admin1 })).status, 204);
    assert.equal((await call("DELETE", `${url}/${nimal.id}`, { token: ctx.admin1 })).status, 404);
    const told = (await call("GET", "/api/me/notifications", { token: ctx.nimal.token })).data.list[0];
    assert.equal(told.type, "member_removed");
    assert.ok(!(await call("GET", url, { token: ctx.admin1 })).data.some((m) => m.id === nimal.id));
  });

  it("clubs have an optional logo and everyone can set a profile picture", async () => {
    const logo = (await uploadImage(ctx.admin1)).data.id;
    const details = { name: "Chess Club", description: "Weekly games and friendly tournaments", contactEmail: "chess@test.lk" };
    const put = (extra) => call("PUT", `/api/clubs/${ctx.club.id}`, { token: ctx.admin1, body: { ...details, ...extra } });
    assert.equal((await put({ logoImageId: logo })).data.logoImageId, logo);
    assert.equal((await put({})).data.logoImageId, logo, "leaving it out keeps the logo");
    assert.equal((await call("GET", "/api/clubs")).data.find((c) => c.id === ctx.club.id).logoImageId, logo);
    assert.equal((await put({ logoImageId: null })).data.logoImageId, null);
    assert.equal((await fetch(`${base}/api/images/${logo}`)).status, 404, "a removed logo is deleted");

    const avatar = (bytes, token = ctx.nimal.token) =>
      fetch(`${base}/api/me/avatar`, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: bytes,
      }).then(async (res) => ({ status: res.status, data: await res.json() }));
    assert.equal((await avatar(FAKE_JPEG, null)).status, 401);
    assert.equal((await avatar(Buffer.from("not a picture at all, just some text"))).status, 400);
    const first = await avatar(FAKE_JPEG);
    assert.equal(first.status, 200);
    assert.ok(first.data.avatarId);
    assert.equal((await fetch(`${base}/api/images/${first.data.avatarId}`)).status, 200);
    const second = await avatar(FAKE_JPEG);
    assert.notEqual(second.data.avatarId, first.data.avatarId);
    assert.equal((await fetch(`${base}/api/images/${first.data.avatarId}`)).status, 404, "the old picture is deleted");
    const users = (await call("GET", "/api/admin/users", { token: ctx.root })).data;
    assert.equal(users.find((u) => u.email === ctx.nimal.user.email).avatarId, second.data.avatarId);
    const removed = await call("DELETE", "/api/me/avatar", { token: ctx.nimal.token });
    assert.equal(removed.data.avatarId, null);
  });

  it("super admins close a club together with everything in it", async () => {
    const cover = (await uploadImage(ctx.root)).data.id;
    const club = (await call("POST", "/api/clubs", { token: ctx.root, body: { ...ctx.clubBody, name: "Temp Club", coverImageId: cover } })).data;
    const nimalId = (await call("GET", "/api/me", { token: ctx.nimal.token })).data.id;
    await call("POST", `/api/clubs/${club.id}/admins`, { token: ctx.root, body: { userId: nimalId } });
    const image = (await uploadImage(ctx.nimal.token)).data.id;
    const event = (
      await call("POST", "/api/events", {
        token: ctx.nimal.token,
        body: { title: "Last Event", eventDate: futureDate(4), venue: "Hall", capacity: 5, imageId: image, clubId: club.id },
      })
    ).data;
    await joinClub(ctx.kasun.token, club.id, ctx.nimal.token);
    await call("POST", `/api/events/${event.id}/register`, { token: ctx.kasun.token, body: {} });

    assert.equal((await call("DELETE", `/api/clubs/${club.id}`, { token: ctx.nimal.token })).status, 403, "club admins cannot");
    assert.equal((await call("DELETE", `/api/clubs/${club.id}`, { token: ctx.root })).status, 204);
    assert.equal((await call("GET", `/api/clubs/${club.id}`)).status, 404);
    assert.equal(await Event.exists({ _id: event.id }), null);
    assert.equal(await Registration.exists({ event: event.id }), null);
    assert.equal((await fetch(`${base}/api/images/${cover}`)).status, 404);
    assert.equal((await call("GET", "/api/me", { token: ctx.nimal.token })).data.role, "STUDENT", "no club left to run");
    const told = (await call("GET", "/api/me/notifications", { token: ctx.kasun.token })).data.list[0];
    assert.equal(told.type, "club_closed");
  });

  it("club admins postpone or cancel an event, and registered students are told", async () => {
    const image = (await uploadImage(ctx.admin1)).data.id;
    const body = { title: "Quiz Night", eventDate: futureDate(5), registrationDeadline: futureDate(4), venue: "Hall", capacity: 10, imageId: image, clubId: ctx.club.id };
    const event = (await call("POST", "/api/events", { token: ctx.admin1, body })).data;
    await call("POST", `/api/events/${event.id}/register`, { token: ctx.nimal.token, body: {} });
    const latest = async () => (await call("GET", "/api/me/notifications", { token: ctx.nimal.token })).data.list[0];
    const postpone = (payload, token = ctx.admin1) => call("PUT", `/api/events/${event.id}/postpone`, { token, body: payload });

    // Postpone
    assert.equal((await postpone({ eventDate: futureDate(9) }, ctx.root)).status, 403, "only the club's admins");
    assert.equal((await postpone({ eventDate: futureDate(9) }, ctx.kasun.token)).status, 403);
    assert.equal((await postpone({ eventDate: futureDate(3) })).status, 400, "must be later than the current date");
    assert.equal((await postpone({})).status, 400);
    const newDate = futureDate(12);
    const moved = await postpone({ eventDate: newDate, reason: "The hall is booked" });
    assert.equal(moved.status, 200);
    assert.equal(moved.data.eventDate, newDate);
    assert.equal(moved.data.postponedFrom, event.eventDate, "remembers the first date");
    assert.equal(moved.data.postponeReason, "The hall is booked");
    assert.equal(moved.data.registrationOpen, true, "the old closing time is kept while it is still ahead");
    assert.equal(moved.data.registeredCount, 1, "registrations are kept");
    let note = await latest();
    assert.equal(note.type, "event_postponed");
    assert.match(note.body, /The hall is booked/);

    // Postponing again keeps the very first date.
    const firstDate = moved.data.postponedFrom;
    const newClose = futureDate(13);
    const again = await postpone({ eventDate: futureDate(14), registrationDeadline: newClose });
    assert.equal(again.data.postponedFrom, firstDate);
    assert.equal(again.data.registrationDeadline, newClose);

    // Cancel
    const cancel = (token = ctx.admin1) => call("PUT", `/api/events/${event.id}/cancel`, { token, body: { reason: "Speaker is ill" } });
    assert.equal((await cancel(ctx.kasun.token)).status, 403);
    const cancelled = await cancel();
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.cancelled, true);
    assert.equal(cancelled.data.cancelReason, "Speaker is ill");
    assert.equal(cancelled.data.registrationOpen, false);
    note = await latest();
    assert.equal(note.type, "event_cancelled");
    assert.match(note.body, /Speaker is ill/);
    assert.equal((await cancel()).status, 400, "already cancelled");

    // A cancelled event stays visible but cannot be changed or joined.
    assert.equal((await call("GET", `/api/events/${event.id}`)).data.cancelled, true);
    assert.equal((await postpone({ eventDate: futureDate(20) })).status, 400);
    assert.equal((await call("PUT", `/api/events/${event.id}`, { token: ctx.admin1, body })).status, 400);
    assert.equal((await call("PUT", `/api/events/${event.id}/feature`, { token: ctx.admin1, body: { featured: true } })).status, 400);
    assert.equal((await call("POST", `/api/events/${event.id}/register`, { token: ctx.kasun.token, body: {} })).status, 400);

    // Deleting it afterwards does not send a second notice.
    assert.equal((await call("DELETE", `/api/events/${event.id}`, { token: ctx.admin1 })).status, 204);
    assert.equal((await latest()).id, note.id);
  });

  it("a started event shows as happening now only after a club admin approves", async () => {
    const image = (await uploadImage(ctx.admin1)).data.id;
    const body = { title: "Open Mic", eventDate: futureDate(2), venue: "Hall", capacity: 10, imageId: image, clubId: ctx.club.id };
    const event = (await call("POST", "/api/events", { token: ctx.admin1, body })).data;
    await call("POST", `/api/events/${event.id}/register`, { token: ctx.nimal.token, body: {} });
    const setLive = (live, token = ctx.admin1) => call("PUT", `/api/events/${event.id}/live`, { token, body: { live } });

    assert.equal((await setLive(true)).status, 400, "not before it starts");

    // It starts.
    await Event.updateOne({ _id: event.id }, { $set: { eventDate: new Date(Date.now() - 10 * 60000) } });
    assert.equal((await call("GET", `/api/events/${event.id}`)).data.liveApproved, false);
    const adminNotes = async () => (await call("GET", "/api/me/notifications", { token: ctx.admin1 })).data.list;
    const ask = (await adminNotes()).filter((n) => n.type === "live_request" && n.link === `/events/${event.id}`);
    assert.equal(ask.length, 1, "the club admin is asked to approve");
    assert.match(ask[0].title, /Open Mic has started/);
    assert.equal((await adminNotes()).filter((n) => n.type === "live_request" && n.link === `/events/${event.id}`).length, 1, "only once");

    assert.equal((await setLive(true, ctx.nimal.token)).status, 403, "students cannot approve");
    assert.equal((await setLive(true, ctx.root)).status, 403, "only the club's own admins");
    const approved = await setLive(true);
    assert.equal(approved.status, 200);
    assert.equal(approved.data.liveApproved, true);
    const studentNote = (await call("GET", "/api/me/notifications", { token: ctx.nimal.token })).data.list[0];
    assert.equal(studentNote.type, "event_live");
    assert.match(studentNote.title, /Open Mic is happening now/);
    assert.equal((await adminNotes()).find((n) => n.id === ask[0].id).read, true, "the request is answered");

    const stopped = await setLive(false);
    assert.equal(stopped.data.liveApproved, false);

    // Too long after the start, it cannot be shown as happening.
    await Event.updateOne({ _id: event.id }, { $set: { eventDate: new Date(Date.now() - 4 * 3600000) } });
    assert.equal((await setLive(true)).status, 400);
    await Event.deleteOne({ _id: event.id });
  });

  it("events have an end time that decides how long they show as happening now", async () => {
    const image = (await uploadImage(ctx.admin1)).data.id;
    const start = futureDate(3);
    const end = new Date(new Date(start).getTime() + 2 * 3600000).toISOString();
    const body = { title: "Workshop", eventDate: start, endDate: end, venue: "Lab", capacity: 5, imageId: image, clubId: ctx.club.id };

    const before = await call("POST", "/api/events", { token: ctx.admin1, body: { ...body, endDate: start } });
    assert.equal(before.status, 400, "must end after it starts");
    assert.match(before.data.message, /end after it starts/);
    const tooLong = new Date(new Date(start).getTime() + 15 * 86400000).toISOString();
    assert.equal((await call("POST", "/api/events", { token: ctx.admin1, body: { ...body, endDate: tooLong } })).status, 400);

    const event = (await call("POST", "/api/events", { token: ctx.admin1, body })).data;
    assert.equal(event.endDate, end);

    // Postponing keeps the same length unless a new end time is given.
    const moved = await call("PUT", `/api/events/${event.id}/postpone`, { token: ctx.admin1, body: { eventDate: futureDate(5) } });
    assert.equal(new Date(moved.data.endDate) - new Date(moved.data.eventDate), 2 * 3600000);

    const setLive = () => call("PUT", `/api/events/${event.id}/live`, { token: ctx.admin1, body: { live: true } });
    // A long event is still on four hours after it starts, because its end time has not come.
    const hour = 3600000;
    await Event.updateOne({ _id: event.id }, { $set: { eventDate: new Date(Date.now() - 4 * hour), endDate: new Date(Date.now() + hour) } });
    assert.ok((await call("GET", "/api/me/notifications", { token: ctx.admin1 })).data.list.some((n) => n.type === "live_request" && n.link === `/events/${event.id}`));
    assert.equal((await setLive()).status, 200);

    // Once the end time has passed it cannot be shown as happening.
    await Event.updateOne({ _id: event.id }, { $set: { eventDate: new Date(Date.now() - hour), endDate: new Date(Date.now() - 60000) }, $unset: { liveApprovedAt: 1 } });
    const ended = await setLive();
    assert.equal(ended.status, 400);
    assert.match(ended.data.message, /already ended/);
    await Event.deleteOne({ _id: event.id });
  });

  it("link previews show an event's or club's title and picture", async () => {
    const owner = await User.findOne();
    const club = await Club.create({ name: "Preview Club", nameLower: "preview club", description: "We <test> previews." });
    const imageId = new mongoose.Types.ObjectId();
    const event = await Event.create({
      title: 'Hack "Night" & Day',
      description: "Bring a laptop.",
      eventDate: new Date(futureDate(3)),
      venue: "Lab 3",
      capacity: 10,
      seatsLeft: 10,
      image: imageId,
      club: club._id,
      createdBy: owner?._id,
    });
    const page = async (path) => {
      const res = await fetch(`${base}${path}`);
      return { status: res.status, type: res.headers.get("content-type"), html: await res.text() };
    };

    // vercel.json rewrites a preview bot's /events/:id to /api?share=events&id=:id.
    const shared = await page(`/api?share=events&id=${event.id}`);
    assert.equal(shared.status, 200);
    assert.match(shared.type, /text\/html/);
    assert.match(shared.html, /<meta property="og:title" content="Hack &quot;Night&quot; &amp; Day" \/>/);
    assert.match(shared.html, new RegExp(`og:image" content="http://[^"]+/api/images/${imageId}"`));
    assert.match(shared.html, new RegExp(`og:url" content="http://[^"]+/events/${event.id}"`));
    assert.match(shared.html, /og:description" content="[^"]*Lab 3 · Preview Club\. Bring a laptop\./);

    // A club without a cover falls back to the default picture; text is escaped.
    const clubPage = await page(`/api?share=clubs&id=${club.id}`);
    assert.match(clubPage.html, /og:image" content="http:\/\/[^"]+\/images\/og-default\.jpg"/);
    assert.match(clubPage.html, /We &lt;test&gt; previews\./);

    // Unknown ids still get a page, and the share switch only works on rewritten requests.
    assert.match((await page("/api?share=events&id=nope")).html, /og:title" content="CampusHub"/);
    assert.equal((await call("GET", `/api/events?share=events&id=${event.id}`)).status, 200);
    assert.ok(Array.isArray((await call("GET", `/api/events?share=events&id=${event.id}`)).data));

    await Event.deleteOne({ _id: event._id });
    await Club.deleteOne({ _id: club._id });
  });

  it("photo & media clubs post albums instead of running events", async () => {
    const cover = (await uploadImage(ctx.root)).data.id;
    const body = { ...ctx.clubBody, name: "Lens Club", coverImageId: cover, kind: "photos" };
    const club = (await call("POST", "/api/clubs", { token: ctx.root, body })).data;
    assert.equal(club.kind, "photos");
    const nimalId = (await call("GET", "/api/me", { token: ctx.nimal.token })).data.id;
    await call("POST", `/api/clubs/${club.id}/admins`, { token: ctx.root, body: { userId: nimalId } });
    await joinClub(ctx.kasun.token, club.id, ctx.nimal.token);

    // No events for photo clubs.
    const image = (await uploadImage(ctx.nimal.token)).data.id;
    const eventBody = { title: "Photo Walk", eventDate: futureDate(3), venue: "Lake", capacity: 5, imageId: image, clubId: club.id };
    const noEvent = await call("POST", "/api/events", { token: ctx.nimal.token, body: eventBody });
    assert.equal(noEvent.status, 400);
    assert.match(noEvent.data.message, /albums instead of running events/);

    // An album can mention another club's event.
    const otherImage = (await uploadImage(ctx.admin1)).data.id;
    const otherBody = { title: "Album Night", eventDate: futureDate(2), venue: "Hall", capacity: 10, imageId: otherImage, clubId: ctx.club.id };
    const event = (await call("POST", "/api/events", { token: ctx.admin1, body: otherBody })).data;
    const photos = [];
    for (let i = 0; i < 3; i += 1) photos.push({ imageId: (await uploadImage(ctx.nimal.token)).data.id, caption: `Shot ${i}` });
    const albumBody = { clubId: club.id, title: "Album Night shots", eventId: event.id, photos };
    assert.equal((await call("POST", "/api/albums", { token: ctx.kasun.token, body: albumBody })).status, 403, "members cannot post");
    assert.equal((await call("POST", "/api/albums", { token: ctx.root, body: albumBody })).status, 403, "only the club's admins post");
    const posted = await call("POST", "/api/albums", { token: ctx.nimal.token, body: albumBody });
    assert.equal(posted.status, 201);
    const album = posted.data;
    assert.equal(album.photoCount, 3);
    assert.equal(album.event.title, "Album Night");
    assert.equal(album.coverImageId, photos[0].imageId);
    const told = (await call("GET", "/api/me/notifications", { token: ctx.kasun.token })).data.list[0];
    assert.equal(told.type, "new_album");
    assert.equal(told.link, `/albums/${album.id}`);

    // Events clubs keep their gallery instead.
    const eventsClubAlbum = { ...albumBody, clubId: ctx.club.id, photos: [{ imageId: otherImage }] };
    assert.equal((await call("POST", "/api/albums", { token: ctx.admin1, body: eventsClubAlbum })).status, 400);

    // Listed for the club and for the event; the club page counts them.
    assert.equal((await call("GET", `/api/albums?clubId=${club.id}`)).data.length, 1);
    assert.equal((await call("GET", `/api/albums?eventId=${event.id}`)).data[0].id, album.id);
    assert.equal((await call("GET", `/api/clubs/${club.id}`)).data.albumCount, 1);

    // Edit: cover, more photos, remove one.
    const third = album.photos[2];
    const edited = await call("PUT", `/api/albums/${album.id}`, {
      token: ctx.nimal.token,
      body: { title: "Album Night", description: "Best of the night", eventId: event.id, coverPhotoId: third.id },
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.coverImageId, third.imageId);
    const more = (await uploadImage(ctx.nimal.token)).data.id;
    const added = await call("POST", `/api/albums/${album.id}/photos`, { token: ctx.nimal.token, body: { photos: [{ imageId: more }] } });
    assert.equal(added.data.photoCount, 4);
    const removed = await call("DELETE", `/api/albums/${album.id}/photos/${third.id}`, { token: ctx.nimal.token });
    assert.equal(removed.data.photoCount, 3);
    assert.equal(removed.data.coverImageId, photos[0].imageId, "the cover falls back to the first photo");
    assert.equal((await fetch(`${base}/api/images/${third.imageId}`)).status, 404);

    // Likes: one each, and only for people who are logged in.
    assert.equal((await call("PUT", `/api/albums/${album.id}/like`)).status, 401);
    assert.deepEqual((await call("PUT", `/api/albums/${album.id}/like`, { token: ctx.kasun.token })).data, { liked: true, likeCount: 1 });
    assert.equal((await call("PUT", `/api/albums/${album.id}/like`, { token: ctx.kasun.token })).data.likeCount, 1, "liking twice counts once");
    assert.equal((await call("PUT", `/api/albums/${album.id}/like`, { token: ctx.admin1 })).data.likeCount, 2);
    assert.equal((await call("GET", `/api/albums/${album.id}`, { token: ctx.kasun.token })).data.liked, true);
    assert.equal((await call("GET", `/api/albums/${album.id}`)).data.liked, false);
    assert.equal((await call("GET", `/api/albums?clubId=${club.id}`)).data[0].likeCount, 2);
    assert.deepEqual((await call("DELETE", `/api/albums/${album.id}/like`, { token: ctx.admin1 })).data, { liked: false, likeCount: 1 });
    assert.equal((await call("DELETE", `/api/albums/${album.id}/like`, { token: ctx.admin1 })).data.likeCount, 1, "un-liking twice changes nothing");

    // Comments: anyone logged in; the club's admins hear about them.
    const commentsUrl = `/api/albums/${album.id}/comments`;
    assert.equal((await call("POST", commentsUrl, { body: { text: "Nice" } })).status, 401);
    assert.equal((await call("POST", commentsUrl, { token: ctx.kasun.token, body: { text: "   " } })).status, 400);
    assert.equal((await call("POST", commentsUrl, { token: ctx.kasun.token, body: { text: "x".repeat(501) } })).status, 400);
    const kasunSays = await call("POST", commentsUrl, { token: ctx.kasun.token, body: { text: "Great shots from the night!" } });
    assert.equal(kasunSays.status, 201);
    assert.equal(kasunSays.data.text, "Great shots from the night!");
    assert.equal(kasunSays.data.canDelete, true);
    const adminTold = (await call("GET", "/api/me/notifications", { token: ctx.nimal.token })).data.list[0];
    assert.equal(adminTold.type, "album_comment");
    assert.equal(adminTold.link, `/albums/${album.id}`);
    const otherSays = (await call("POST", commentsUrl, { token: ctx.admin1, body: { text: "Lovely light" } })).data;
    const asKasun = (await call("GET", commentsUrl, { token: ctx.kasun.token })).data;
    assert.deepEqual(asKasun.map((c) => c.text), ["Great shots from the night!", "Lovely light"], "oldest first");
    assert.deepEqual(asKasun.map((c) => c.canDelete), [true, false], "only your own");
    assert.deepEqual((await call("GET", commentsUrl, { token: ctx.nimal.token })).data.map((c) => c.canDelete), [true, true], "club admins delete any");
    assert.equal((await call("GET", `/api/albums/${album.id}`)).data.commentCount, 2);

    // Only the author, the club's admins and super admins delete a comment.
    assert.equal((await call("DELETE", `${commentsUrl}/${otherSays.id}`, { token: ctx.kasun.token })).status, 403);
    assert.equal((await call("DELETE", `${commentsUrl}/${otherSays.id}`, { token: ctx.nimal.token })).status, 204);
    assert.equal((await call("DELETE", `${commentsUrl}/${kasunSays.data.id}`, { token: ctx.kasun.token })).status, 204);
    assert.equal((await call("DELETE", `${commentsUrl}/${kasunSays.data.id}`, { token: ctx.kasun.token })).status, 404);
    assert.equal((await call("GET", `/api/albums/${album.id}`)).data.commentCount, 0);

    // Too many comments in a minute are refused.
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await call("POST", commentsUrl, { token: ctx.kasun.token, body: { text: `Comment ${i}` } })).status, 201);
    }
    assert.equal((await call("POST", commentsUrl, { token: ctx.kasun.token, body: { text: "One more" } })).status, 429);
    await AlbumComment.deleteMany({ album: album.id });
    await Album.updateOne({ _id: album.id }, { $set: { commentCount: 0 } });

    // The club can turn comments off; likes stay.
    const quiet = await call("PUT", `/api/clubs/${club.id}`, {
      token: ctx.nimal.token,
      body: { ...ctx.clubBody, coverImageId: undefined, name: "Lens Club", albumComments: false },
    });
    assert.equal(quiet.data.albumComments, false);
    assert.equal((await call("GET", `/api/albums/${album.id}`)).data.commentsOn, false);
    assert.equal((await call("POST", commentsUrl, { token: ctx.admin1, body: { text: "Hello" } })).status, 403);
    assert.equal((await call("PUT", `/api/albums/${album.id}/like`, { token: ctx.admin1 })).status, 200);
    await call("PUT", `/api/clubs/${club.id}`, {
      token: ctx.nimal.token,
      body: { ...ctx.clubBody, coverImageId: undefined, name: "Lens Club", albumComments: true },
    });
    assert.equal((await call("POST", commentsUrl, { token: ctx.admin1, body: { text: "Back on" } })).status, 201);

    // Album link previews.
    const preview = await (await fetch(`${base}/api?share=albums&id=${album.id}`)).text();
    assert.match(preview, /og:title" content="Album Night"/);
    assert.match(preview, /og:description" content="3 photos · Lens Club\. Best of the night"/);

    // Album photos count in the rankings.
    const rankings = (await call("GET", "/api/clubs/rankings")).data.list;
    assert.equal(rankings.find((r) => r.club.id === club.id).photos, 3);

    // Deleting the event keeps the album, without the mention.
    assert.equal((await call("DELETE", `/api/events/${event.id}`, { token: ctx.admin1 })).status, 204);
    assert.equal((await call("GET", `/api/albums/${album.id}`)).data.event, null);

    // An events club with upcoming events cannot switch to photos.
    const switchBody = { ...ctx.clubBody, coverImageId: undefined, name: "Lens Club", kind: "events" };
    assert.equal((await call("PUT", `/api/clubs/${club.id}`, { token: ctx.nimal.token, body: switchBody })).data.kind, "events");
    const walk = await call("POST", "/api/events", { token: ctx.nimal.token, body: eventBody });
    assert.equal(walk.status, 201);
    const back = await call("PUT", `/api/clubs/${club.id}`, { token: ctx.nimal.token, body: { ...switchBody, kind: "photos" } });
    assert.equal(back.status, 400);
    assert.match(back.data.message, /upcoming events/);

    // Closing the club removes its albums and their photos, likes and comments.
    assert.equal((await call("DELETE", `/api/clubs/${club.id}`, { token: ctx.root })).status, 204);
    assert.equal((await call("GET", `/api/albums/${album.id}`)).status, 404);
    assert.equal(await AlbumLike.countDocuments({ album: album.id }), 0);
    assert.equal(await AlbumComment.countDocuments({ album: album.id }), 0);
    assert.equal((await fetch(`${base}/api/images/${photos[0].imageId}`)).status, 404);
  });

  it("ticketed events sell tickets through checkout, and tickets are checked once at the door", async () => {
    const photo = (await uploadImage(ctx.admin1)).data.id;
    const body = {
      title: "Music Night",
      eventDate: futureDate(6),
      venue: "Open Air Theatre",
      capacity: 5,
      imageId: (await uploadImage(ctx.admin1)).data.id,
      photoIds: [photo],
      clubId: ctx.club.id,
      ticketed: true,
      ticketTypes: [
        { title: "Single", price: 1500 },
        { title: "Couple package", price: 2500.5 },
      ],
    };
    const noTypes = await call("POST", "/api/events", { token: ctx.admin1, body: { ...body, ticketTypes: [] } });
    assert.equal(noTypes.status, 400);
    assert.match(noTypes.data.message, /at least one ticket type/);
    const created = await call("POST", "/api/events", { token: ctx.admin1, body });
    assert.equal(created.status, 201, created.data?.message);
    const event = created.data;
    assert.equal(event.ticketed, true);
    assert.deepEqual(event.photoIds, [photo]);
    const [single, couple] = event.ticketTypes;
    assert.equal(couple.price, 2500.5);

    // Free registration is not how you get in.
    const register = await call("POST", `/api/events/${event.id}/register`, { token: ctx.nimal.token, body: { studentId: "IT21000001" } });
    assert.equal(register.status, 400);

    const checkout = (token, items, phone = "0771234567") =>
      call("POST", "/api/tickets/checkout", { token, body: { eventId: event.id, items, phone } });
    assert.equal((await checkout(ctx.root, [{ typeId: single.id, quantity: 1 }])).status, 403, "super admins do not buy");
    assert.equal((await checkout(ctx.nimal.token, [{ typeId: single.id, quantity: 6 }])).status, 409, "only 5 tickets");
    assert.equal((await checkout(ctx.nimal.token, [{ typeId: single.id, quantity: 1 }], "abc")).status, 400, "phone checked");

    // Nimal holds 3 tickets; no gateway is set up in tests, so a test payment stands in.
    const started = await checkout(ctx.nimal.token, [
      { typeId: single.id, quantity: 1 },
      { typeId: couple.id, quantity: 2 },
    ]);
    assert.equal(started.status, 201);
    assert.equal(started.data.demo, true);
    const orderId = started.data.orderId;
    assert.equal((await call("GET", `/api/events/${event.id}`)).data.registeredCount, 3, "held while paying");
    assert.equal((await checkout(ctx.kasun.token, [{ typeId: single.id, quantity: 3 }])).status, 409, "only 2 left");
    assert.equal((await call("GET", `/api/tickets/orders/${orderId}`, { token: ctx.kasun.token })).status, 404, "not their order");

    const paid = await call("POST", `/api/tickets/orders/${orderId}/demo-pay`, { token: ctx.nimal.token });
    assert.equal(paid.status, 200);
    assert.equal(paid.data.status, "paid");
    assert.equal(paid.data.amount, 6501);
    assert.equal(paid.data.tickets.length, 3);
    assert.match(paid.data.tickets[0].code, /^[A-Z2-9]{20}$/);
    assert.equal((await call("POST", `/api/tickets/orders/${orderId}/demo-pay`, { token: ctx.nimal.token })).status, 400, "paid once");
    const mine = (await call("GET", "/api/tickets/mine", { token: ctx.nimal.token })).data;
    assert.equal(mine.filter((t) => t.eventId === event.id).length, 3);
    const receipt = (await call("GET", "/api/me/notifications", { token: ctx.nimal.token })).data.list[0];
    assert.equal(receipt.type, "ticket_purchased");
    const nimalId = (await call("GET", "/api/me", { token: ctx.nimal.token })).data.id;
    assert.ok(await Registration.exists({ event: event.id, user: nimalId }), "ticket holders count as going");
    assert.equal((await call("DELETE", `/api/events/${event.id}/register`, { token: ctx.nimal.token })).status, 400, "tickets are not returned here");

    // Unpaid orders give their tickets back: cancelled, or once the hold runs out.
    const kasunOrder = (await checkout(ctx.kasun.token, [{ typeId: single.id, quantity: 2 }])).data.orderId;
    assert.equal((await call("GET", `/api/events/${event.id}`)).data.registeredCount, 5);
    const cancelled = await call("POST", `/api/tickets/orders/${kasunOrder}/cancel`, { token: ctx.kasun.token });
    assert.equal(cancelled.data.status, "cancelled");
    assert.equal((await call("GET", `/api/events/${event.id}`)).data.registeredCount, 3);
    const late = (await checkout(ctx.kasun.token, [{ typeId: single.id, quantity: 1 }])).data.orderId;
    await Order.updateOne({ _id: late }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await call("GET", `/api/tickets/orders/${late}`, { token: ctx.kasun.token })).data.status, "expired");
    assert.equal((await call("GET", `/api/events/${event.id}`)).data.registeredCount, 3);

    // The club can't switch off ticket sales or go below what is sold.
    const edit = (changes) => call("PUT", `/api/events/${event.id}`, { token: ctx.admin1, body: { ...body, ticketTypes: event.ticketTypes, ...changes } });
    assert.match((await edit({ ticketed: false })).data.message, /already been sold/);
    assert.match((await edit({ capacity: 2 })).data.message, /places already taken/);
    const edited = await edit({ capacity: 8, photoIds: [] });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.ticketTypes[0].id, single.id, "ticket types keep their ids");
    assert.equal((await fetch(`${base}/api/images/${photo}`)).status, 404, "removed photos are deleted");

    // Scanners: club admins, plus members they choose.
    const kasun = (await call("GET", "/api/me", { token: ctx.kasun.token })).data;
    const kasunId = kasun.id;
    const joined = await call("POST", `/api/clubs/${ctx.club.id}/join`, { token: ctx.kasun.token });
    if (joined.status === 202) await call("POST", `/api/clubs/${ctx.club.id}/requests/${kasunId}/approve`, { token: ctx.admin1 });
    const code = paid.data.tickets[0].code;
    const check = (token, value = code) => call("POST", "/api/tickets/check", { token, body: { eventId: event.id, code: value } });
    assert.equal((await check(ctx.kasun.token)).status, 403, "not a scanner yet");
    const setScanners = await call("PUT", `/api/tickets/events/${event.id}/scanners`, { token: ctx.admin1, body: { userIds: [kasunId] } });
    assert.equal(setScanners.status, 200);
    const outsider = (await call("GET", "/api/me", { token: ctx.admin2 })).data.id;
    const notMember = await call("PUT", `/api/tickets/events/${event.id}/scanners`, { token: ctx.admin1, body: { userIds: [outsider] } });
    assert.equal(notMember.status, 400, "scanners must be club members");
    assert.deepEqual((await call("GET", "/api/tickets/scanning", { token: ctx.kasun.token })).data.map((e) => e.id), [event.id]);

    const first = await check(ctx.kasun.token, `CAMPUSHUB:${code}`);
    assert.equal(first.data.result, "valid");
    assert.equal(first.data.ticket.typeTitle, paid.data.tickets[0].typeTitle);
    assert.equal(first.data.checkedIn, 1);
    const second = await check(ctx.admin1, code.toLowerCase().replace(/(.{5})/g, "$1-"));
    assert.equal(second.data.result, "used", "a ticket gets in once");
    assert.equal(second.data.usedBy, kasun.name);
    assert.equal((await check(ctx.admin1, "NOTAREALTICKETCODE22")).data.result, "not_found");

    const summary = (await call("GET", `/api/tickets/events/${event.id}/summary`, { token: ctx.admin1 })).data;
    assert.equal(summary.sold, 3);
    assert.equal(summary.revenue, 6501);
    assert.equal(summary.checkedIn, 1);
    assert.equal(summary.available, 5);
    assert.deepEqual(summary.types.map((t) => [t.title, t.sold]).sort(), [["Couple package", 2], ["Single", 1]]);

    // Deleting the event removes its orders and tickets.
    assert.equal((await call("DELETE", `/api/events/${event.id}`, { token: ctx.admin1 })).status, 204);
    assert.equal(await Ticket.exists({ event: event.id }), null);
    assert.equal(await Order.exists({ event: event.id }), null);
  });

  it("a couple ticket takes two places, and a ticket type can have its own limit", async () => {
    const body = {
      title: "Valentine's Dance",
      eventDate: futureDate(7),
      venue: "Main Hall",
      capacity: 6,
      imageId: (await uploadImage(ctx.admin1)).data.id,
      clubId: ctx.club.id,
      ticketed: true,
      ticketTypes: [
        { title: "Single", price: 1000 },
        { title: "Couple package", price: 1800, admits: 2, limit: 2 },
      ],
    };
    const bad = await call("POST", "/api/events", { token: ctx.admin1, body: { ...body, ticketTypes: [{ title: "Group", price: 1, admits: 0 }] } });
    assert.equal(bad.status, 400, "a ticket lets in at least one person");
    const createdDance = await call("POST", "/api/events", { token: ctx.admin1, body });
    assert.equal(createdDance.status, 201, createdDance.data?.message);
    const event = createdDance.data;
    const [single, couple] = event.ticketTypes;
    assert.deepEqual([single.admits, single.limit, single.left], [1, null, null]);
    assert.deepEqual([couple.admits, couple.limit, couple.left], [2, 2, 2]);

    const checkout = (token, items) =>
      call("POST", "/api/tickets/checkout", { token, body: { eventId: event.id, items, phone: "0771234567" } });
    const tooMany = await checkout(ctx.nimal.token, [{ typeId: couple.id, quantity: 3 }]);
    assert.equal(tooMany.status, 409, "only 2 couple packages");
    assert.match(tooMany.data.message, /Only 2 Couple package tickets are left/);

    // 2 couples and 1 single: 3 tickets, 5 people.
    const order = await checkout(ctx.nimal.token, [
      { typeId: couple.id, quantity: 2 },
      { typeId: single.id, quantity: 1 },
    ]);
    assert.equal(order.status, 201, order.data?.message);
    let now = (await call("GET", `/api/events/${event.id}`)).data;
    assert.equal(now.registeredCount, 5, "places count people");
    assert.equal(now.ticketTypes[1].left, 0);
    assert.match((await checkout(ctx.kasun.token, [{ typeId: couple.id, quantity: 1 }])).data.message, /sold out/);
    assert.equal((await checkout(ctx.kasun.token, [{ typeId: single.id, quantity: 2 }])).status, 409, "1 place left");

    const paid = (await call("POST", `/api/tickets/orders/${order.data.orderId}/demo-pay`, { token: ctx.nimal.token })).data;
    assert.equal(paid.people, 5);
    assert.deepEqual(paid.tickets.map((t) => t.admits).sort(), [1, 2, 2]);
    const coupleTicket = paid.tickets.find((t) => t.admits === 2);
    const scanned = await call("POST", "/api/tickets/check", { token: ctx.admin1, body: { eventId: event.id, code: coupleTicket.code } });
    assert.equal(scanned.data.ticket.admits, 2, "the scanner sees it lets in two");

    // A cancelled hold gives back its places and its type's tickets.
    const held = await checkout(ctx.kasun.token, [{ typeId: single.id, quantity: 1 }]);
    await call("POST", `/api/tickets/orders/${held.data.orderId}/cancel`, { token: ctx.kasun.token });
    now = (await call("GET", `/api/events/${event.id}`)).data;
    assert.equal(now.registeredCount, 5);

    // The club can raise a type's limit, not lower it below what is sold.
    const edit = (ticketTypes, extra = {}) =>
      call("PUT", `/api/events/${event.id}`, { token: ctx.admin1, body: { ...body, ticketTypes, ...extra } });
    const lower = await edit([single, { ...couple, limit: 1 }]);
    assert.equal(lower.status, 400);
    assert.match(lower.data.message, /cannot be lower than 2/);
    const raised = await edit([single, { ...couple, limit: 4 }], { capacity: 10 });
    assert.equal(raised.status, 200, raised.data?.message);
    assert.equal(raised.data.ticketTypes[1].left, 2, "sold tickets carry over");
    const summary = (await call("GET", `/api/tickets/events/${event.id}/summary`, { token: ctx.admin1 })).data;
    assert.equal(summary.people, 5);
    assert.equal(summary.peopleIn, 2);
    assert.deepEqual(
      summary.types.map((t) => [t.title, t.sold, t.people, t.left]),
      [["Single", 1, 1, null], ["Couple package", 2, 4, 2]]
    );
    await call("DELETE", `/api/events/${event.id}`, { token: ctx.admin1 });
  });

  it("PayHere payments are signed, and only a verified success issues tickets", async () => {
    process.env.PAYHERE_MERCHANT_ID = "1211149";
    process.env.PAYHERE_MERCHANT_SECRET = "test-merchant-secret";
    try {
      const { createHash } = await import("node:crypto");
      const md5 = (t) => createHash("md5").update(t).digest("hex").toUpperCase();
      const event = (
        await call("POST", "/api/events", {
          token: ctx.admin1,
          body: {
            title: "Paid Gig",
            eventDate: futureDate(8),
            venue: "Hall",
            capacity: 10,
            imageId: (await uploadImage(ctx.admin1)).data.id,
            clubId: ctx.club.id,
            ticketed: true,
            ticketTypes: [{ title: "Entry", price: 1000 }],
          },
        })
      ).data;
      const started = await call("POST", "/api/tickets/checkout", {
        token: ctx.nimal.token,
        body: { eventId: event.id, items: [{ typeId: event.ticketTypes[0].id, quantity: 2 }], phone: "0771234567" },
      });
      assert.equal(started.status, 201);
      const { url, fields } = started.data.payment;
      assert.equal(url, "https://sandbox.payhere.lk/pay/checkout");
      assert.equal(fields.amount, "2000.00");
      assert.equal(fields.currency, "LKR");
      assert.equal(fields.hash, md5(`1211149${fields.order_id}2000.00LKR${md5("test-merchant-secret")}`));
      assert.match(fields.notify_url, /\/api\/tickets\/payhere\/notify$/);
      assert.equal((await call("POST", `/api/tickets/orders/${fields.order_id}/demo-pay`, { token: ctx.nimal.token })).status, 404, "no test payments with a real gateway");

      const notify = async (status, { amount = "2000.00", secret = "test-merchant-secret" } = {}) => {
        const sig = md5(`1211149${fields.order_id}${amount}LKR${status}${md5(secret)}`);
        const res = await fetch(`${base}/api/tickets/payhere/notify`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ merchant_id: "1211149", order_id: fields.order_id, payment_id: "320025071278", payhere_amount: amount, payhere_currency: "LKR", status_code: String(status), md5sig: sig }),
        });
        return res.status;
      };
      const order = () => call("GET", `/api/tickets/orders/${fields.order_id}`, { token: ctx.nimal.token });
      assert.equal(await notify(2, { secret: "wrong" }), 400, "forged notice");
      assert.equal(await notify(2, { amount: "1.00" }), 200);
      assert.equal((await order()).data.status, "pending", "wrong amount is ignored");
      assert.equal(await notify(2), 200);
      const done = (await order()).data;
      assert.equal(done.status, "paid");
      assert.equal(done.method, "payhere");
      assert.equal(done.tickets.length, 2);
      assert.equal(await notify(2), 200);
      assert.equal(await Ticket.countDocuments({ order: fields.order_id }), 2, "a repeated notice issues no more tickets");
      await call("DELETE", `/api/events/${event.id}`, { token: ctx.admin1 });
    } finally {
      delete process.env.PAYHERE_MERCHANT_ID;
      delete process.env.PAYHERE_MERCHANT_SECRET;
    }
  });

  it("unknown API routes return JSON 404", async () => {
    const res = await call("GET", "/api/nope");
    assert.equal(res.status, 404);
    assert.equal(res.data.message, "Not found");
  });
});
