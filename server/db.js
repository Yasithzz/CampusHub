import dns from "node:dns";
import mongoose from "mongoose";

// Some networks reject the SRV lookup that mongodb+srv:// needs, so use public DNS.
dns.setServers(["8.8.8.8", "1.1.1.1"]);

// Serverless functions can be re-used between requests, so the connection is cached
// on globalThis to avoid opening a new connection every time.
const cache = (globalThis.__campushubMongo ??= { conn: null, promise: null });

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
  return cache.conn;
}