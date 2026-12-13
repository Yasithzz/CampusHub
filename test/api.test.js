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

const { default: app } = await import("../server/app.js");
const { connectDB } = await import("../server/db.js");
const { default: User } = await import("../server/models/User.js");
const { default: Club } = await import("../server/models/Club.js");
const { default: Event } = await import("../server/models/Event.js");
const { default: Registration } = await import("../server/models/Registration.js");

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
  await Promise.all([User.init(), Club.init(), Event.init(), Registration.init()]);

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
      body: { name: "Kasun", email: "Kasun@Test.lk", password: "secret1" },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.user.role, "STUDENT");
    assert.equal(ok.data.user.email, "kasun@test.lk");
    ctx.kasun = ok.data;

    const dup = await call("POST", "/api/auth/register", {
      body: { name: "Kasun", email: "kasun@test.lk", password: "secret1" },
    });
    assert.equal(dup.status, 409);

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

  it("only club admins can create clubs and events", async () => {
    const student = ctx.kasun.token;
    assert.equal((await call("POST", "/api/clubs", { body: { name: "Chess" } })).status, 401);
    assert.equal((await call("POST", "/api/clubs", { token: student, body: { name: "Chess" } })).status, 403);

    ctx.admin1 = (await login("admin1@test.lk", "Passw0rd!")).token;
    ctx.admin2 = (await login("admin2@test.lk", "Passw0rd!")).token;

    ctx.img = (await uploadImage(ctx.admin1)).data.id;
    ctx.clubBody = { description: "Weekly games and friendly tournaments", contactEmail: "chess@test.lk", coverImageId: ctx.img };

    const club = await call("POST", "/api/clubs", {
      token: ctx.admin1,
      body: { name: "Chess Club", ...ctx.clubBody },
    });
    assert.equal(club.status, 201);
    assert.equal(club.data.memberCount, 1);
    assert.equal(club.data.member, true);
    ctx.club = club.data;

    const dup = await call("POST", "/api/clubs", { token: ctx.admin1, body: { name: "chess club", ...ctx.clubBody } });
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
    const reg = await call("POST", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token, body: { studentId: "IT21000001" } });
    assert.equal(reg.status, 204);

    const again = await call("POST", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token, body: { studentId: "IT21000001" } });
    assert.equal(again.status, 409);

    const nimal = (
      await call("POST", "/api/auth/register", { body: { name: "Nimal", email: "nimal@test.lk", password: "secret1" } })
    ).data;
    const full = await call("POST", `/api/events/${ctx.event.id}/register`, { token: nimal.token, body: { studentId: "IT21000001" } });
    assert.equal(full.status, 409);
    assert.match(full.data.message, /full/i);

    assert.equal((await call("GET", `/api/events/${ctx.event.id}`)).data.registeredCount, 1);

    const mine = await call("GET", "/api/me/events", { token: ctx.kasun.token });
    assert.equal(mine.data.length, 1);
    assert.equal(mine.data[0].id, ctx.event.id);

    assert.equal((await call("DELETE", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token })).status, 204);
    assert.equal((await call("DELETE", `/api/events/${ctx.event.id}/register`, { token: ctx.kasun.token })).status, 404);
    assert.equal((await call("GET", `/api/events/${ctx.event.id}`)).data.registeredCount, 0);

    assert.equal((await call("POST", `/api/events/${ctx.event.id}/register`, { token: nimal.token, body: { studentId: "IT21000001" } })).status, 204);
    ctx.nimal = nimal;
  });

  it("two people racing for the last seat: exactly one wins", async () => {
    const created = await call("POST", "/api/events", {
      token: ctx.admin1,
      body: { title: "Last seat", eventDate: futureDate(4), venue: "Hall", capacity: 1, imageId: ctx.img, clubId: ctx.club.id },
    });
    const results = await Promise.all([
      call("POST", `/api/events/${created.data.id}/register`, { token: ctx.kasun.token, body: { studentId: "IT21000001" } }),
      call("POST", `/api/events/${created.data.id}/register`, { token: ctx.nimal.token, body: { studentId: "IT21000001" } }),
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
    const res = await call("POST", `/api/events/${past._id}/register`, { token: ctx.kasun.token, body: { studentId: "IT21000001" } });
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
    await call("POST", `/api/events/${impossible.data.id}/register`, { token: ctx.kasun.token, body: { studentId: "IT21000001" } });
    await call("POST", `/api/events/${impossible.data.id}/register`, { token: ctx.nimal.token, body: { studentId: "IT21000001" } });
    const below = await call("PUT", `/api/events/${impossible.data.id}`, {
      token: ctx.admin1,
      body: { title: "Tiny", eventDate: futureDate(6), venue: "Room", capacity: 1, clubId: ctx.club.id },
    });
    assert.equal(below.status, 400);
  });

  it("joins and leaves clubs", async () => {
    assert.equal((await call("POST", `/api/clubs/${ctx.club.id}/join`)).status, 401);
    assert.equal((await call("POST", `/api/clubs/${ctx.club.id}/join`, { token: ctx.kasun.token })).status, 204);
    assert.equal((await call("POST", `/api/clubs/${ctx.club.id}/join`, { token: ctx.kasun.token })).status, 204);

    let clubs = await call("GET", "/api/clubs", { token: ctx.kasun.token });
    assert.equal(clubs.data[0].memberCount, 2); // admin + kasun, joining twice does not double count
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
    const root = (await login("root@test.lk", "Passw0rd!")).token;
    assert.equal((await call("GET", "/api/me/managed/clubs", { token: root })).data.length, 1);
    ctx.root = root;
  });

  it("super admin manages roles; others cannot", async () => {
    assert.equal((await call("GET", "/api/admin/users", { token: ctx.kasun.token })).status, 403);
    assert.equal((await call("GET", "/api/admin/users")).status, 401);

    const users = await call("GET", "/api/admin/users", { token: ctx.root });
    assert.equal(users.status, 200);
    const kasun = users.data.find((u) => u.email === "kasun@test.lk");
    const root = users.data.find((u) => u.email === "root@test.lk");

    const promoted = await call("PUT", `/api/admin/users/${kasun.id}/role`, { token: ctx.root, body: { role: "CLUB_ADMIN" } });
    assert.equal(promoted.status, 200);
    assert.equal(promoted.data.role, "CLUB_ADMIN");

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
    const missing = await call("POST", "/api/clubs", { token: ctx.admin1, body: { name: "Film Club" } });
    assert.equal(missing.status, 400);
    const badImage = await call("POST", "/api/clubs", {
      token: ctx.admin1,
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

    assert.equal((await call("POST", url, { token: ctx.nimal.token, body: { studentId: "IT21000001", answers: {} } })).status, 400);
    const badChoice = await call("POST", url, {
      token: ctx.nimal.token,
      body: { studentId: "IT21000001", answers: { [idField.id]: "IT123", [sizeField.id]: "XXL" } },
    });
    assert.equal(badChoice.status, 400);
    const answers = { [idField.id]: "IT123", [sizeField.id]: "M" };
    const noId = await call("POST", url, { token: ctx.nimal.token, body: { answers } });
    assert.equal(noId.status, 400);
    assert.equal(noId.data.message, "Student ID is required");
    for (const bad of ["IT 2104", "IT-2104", "IT_21", "21\\04", "<b>1</b>"]) {
      const res = await call("POST", url, { token: ctx.nimal.token, body: { studentId: bad, answers } });
      assert.equal(res.status, 400, bad);
      assert.match(res.data.message, /letters, numbers and \//);
    }
    const ok = await call("POST", url, { token: ctx.nimal.token, body: { studentId: " 2021/cs/045 ", answers } });
    assert.equal(ok.status, 204);
    assert.equal((await call("GET", "/api/me", { token: ctx.nimal.token })).data.studentId, "2021/CS/045");

    const list = await call("GET", `/api/me/managed/events/${created.data.id}/registrations`, { token: ctx.admin1 });
    assert.deepEqual(list.data.columns.map((c) => c.label), ["Student ID", "T-shirt size", "Phone"]);
    assert.equal(list.data.list[0].studentId, "2021/CS/045");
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

    const late = await call("POST", `/api/events/${id}/register`, { token: ctx.nimal.token, body: { studentId: "IT21000001" } });
    assert.equal(late.status, 400);
    assert.match(late.data.message, /closed/i);

    assert.equal((await call("PUT", windowUrl, { token: ctx.admin1, body: { registrationDeadline: futureDate(11) } })).status, 400);
    const extended = await call("PUT", windowUrl, { token: ctx.admin1, body: { registrationDeadline: futureDate(7) } });
    assert.equal(extended.status, 200);
    assert.equal(extended.data.registrationOpen, true);
    assert.equal((await call("POST", `/api/events/${id}/register`, { token: ctx.nimal.token, body: { studentId: "IT21000001" } })).status, 204);
  });

  it("deleting an event removes its registrations", async () => {
    assert.equal((await call("DELETE", `/api/events/${ctx.event.id}`, { token: ctx.admin1 })).status, 204);
    assert.equal((await call("GET", `/api/events/${ctx.event.id}`)).status, 404);
    assert.equal(await Registration.countDocuments({ event: ctx.event.id }), 0);
  });

  it("unknown API routes return JSON 404", async () => {
    const res = await call("GET", "/api/nope");
    assert.equal(res.status, 404);
    assert.equal(res.data.message, "Not found");
  });
});
