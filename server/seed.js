// Creates the first super admin from ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in .env.
//   npm run seed
// Does nothing if the database already has users.
import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import User from "./models/User.js";
import Club from "./models/Club.js";
import Event from "./models/Event.js";
import Registration from "./models/Registration.js";

const required = ["ADMIN_NAME", "ADMIN_EMAIL", "ADMIN_PASSWORD"];
const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length > 0) {
  console.error(`Cannot create the super admin. Set these in .env first: ${missing.join(", ")}`);
  process.exit(1);
}

await connectDB();
await Promise.all([User.init(), Club.init(), Event.init(), Registration.init()]);

if ((await User.countDocuments()) > 0) {
  console.log("The database already has users, so nothing was added.");
  await mongoose.disconnect();
  process.exit(0);
}

const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const admin = await User.create({
  name: ADMIN_NAME,
  email: ADMIN_EMAIL,
  password: await bcrypt.hash(ADMIN_PASSWORD, 10),
  role: "SUPER_ADMIN",
});
console.log(`Super admin created: ${admin.email}`);

await mongoose.disconnect();
