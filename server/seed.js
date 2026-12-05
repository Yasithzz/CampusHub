// Creates the first super admin (and optional demo data).
//   npm run seed              -> admin + demo clubs, events and users
//   npm run seed -- --no-demo -> only the admin account
import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import User from "./models/User.js";
import Club from "./models/Club.js";
import Event from "./models/Event.js";
import Registration from "./models/Registration.js";
import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);

const withDemo = !process.argv.includes("--no-demo");

await connectDB();
await Promise.all([User.init(), Club.init(), Event.init(), Registration.init()]);

if ((await User.countDocuments()) > 0) {
  console.log("The database already has users, so nothing was added.");
  await mongoose.disconnect();
  process.exit(0);
}

const makeUser = async (name, email, password, role) =>
  User.create({ name, email: email.toLowerCase(), password: await bcrypt.hash(password, 10), role });

const adminEmail = process.env.ADMIN_EMAIL || "admin@campushub.lk";
const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe@123";
await makeUser(process.env.ADMIN_NAME || "Super Admin", adminEmail, adminPassword, "SUPER_ADMIN");
console.log(`Super admin created: ${adminEmail}`);

if (withDemo) {
  const clubAdmin = await makeUser("Nimali Perera", "clubadmin@campushub.lk", "Club@123", "CLUB_ADMIN");
  await makeUser("Kasun Silva", "student@campushub.lk", "Student@123", "STUDENT");

  const makeClub = (name, description) =>
    Club.create({ name, nameLower: name.toLowerCase(), description, admin: clubAdmin._id, members: [clubAdmin._id] });
  const computing = await makeClub(
    "Computing Society",
    "Workshops, hackathons and talks for anyone curious about software."
  );
  const photo = await makeClub(
    "Photography Club",
    "Photo walks, editing sessions and an annual campus exhibition."
  );

  const at = (daysAhead, hour) => {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const makeEvent = (club, title, description, eventDate, venue, capacity) =>
    Event.create({ club: club._id, title, description, eventDate, venue, capacity, seatsLeft: capacity });

  await makeEvent(computing, "Intro to Git & GitHub workshop", "Hands-on session: commits, branches and pull requests.", at(3, 14), "Lab 2", 40);
  await makeEvent(computing, "24-hour campus hackathon", "Form a team, build something useful, demo it to the judges.", at(10, 9), "Main Auditorium", 120);
  await makeEvent(photo, "Sunrise photo walk", "Meet at the main gate. Any camera, phones welcome.", at(5, 6), "Main Gate", 25);
  await makeEvent(photo, "Lightroom basics", "Editing workflow for beginners. Bring your laptop.", at(14, 15), "Seminar Room 1", 30);
  console.log("Demo club admin, student, clubs and events created.");
}

await mongoose.disconnect();
