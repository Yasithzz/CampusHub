import dns from "node:dns";
import mongoose from "mongoose";

// Some networks reject the SRV lookup that mongodb+srv:// needs, so use public DNS.
dns.setServers(["8.8.8.8", "1.1.1.1"]);

// Serverless functions can be re-used between requests, so the connection is cached
// on globalThis to avoid opening a new connection every time.
const cache = (globalThis.__campushubMongo ??= { conn: null, promise: null, migrated: null });

/**
 * Brings older data up to date. Safe to run many times.
 * - Clubs had one `admin`; now they have a list of `admins`.
 * - Super admins oversee clubs and are no longer club members.
 */
export async function upgradeData(db) {
  const clubs = db.collection("clubs");
  await clubs.updateMany({ admin: { $exists: true } }, [
    { $set: { admins: { $setUnion: [{ $ifNull: ["$admins", []] }, ["$admin"]] } } },
    { $unset: "admin" },
  ]);
  const supers = await db.collection("users").find({ role: "SUPER_ADMIN" }, { projection: { _id: 1 } }).toArray();
  if (supers.length > 0) {
    const ids = supers.map((u) => u._id);
    await clubs.updateMany({ members: { $in: ids } }, { $pull: { members: { $in: ids } } });
  }
}

/** Runs upgradeData once per server start. */
function migrate(db) {
  cache.migrated ??= upgradeData(db).catch((err) => {
    cache.migrated = null;
    throw err;
  });
  return cache.migrated;
}

export async function connectDB() {
  if (cache.conn) return cache.conn;

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  if (!cache.promise) {
    cache.promise = mongoose.connect(uri, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 8000,
    });
  }

  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null;
    throw err;
  }
  await migrate(cache.conn.connection.db);
  return cache.conn;
}