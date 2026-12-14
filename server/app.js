import express from "express";
import { authOptional } from "./auth.js";
import { connectDB } from "./db.js";
import { asyncHandler, errorHandler } from "./errors.js";
import authRoutes from "./routes/auth.js";
import meRoutes from "./routes/me.js";
import clubRoutes from "./routes/clubs.js";
import eventRoutes from "./routes/events.js";
import adminRoutes from "./routes/admin.js";
import imageRoutes from "./routes/images.js";
import shareRoutes from "./routes/share.js";
import albumRoutes from "./routes/albums.js";
import ticketRoutes from "./routes/tickets.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

// Link preview bots asking for an event, club or album page are rewritten to /api?share=events&id=...
// by vercel.json; hand those to the share routes.
app.use((req, res, next) => {
  const { share, id } = req.query;
  const fromRewrite = ["/", "/api", "/api/"].includes(req.path) || /^\/(events|clubs|albums)\/[^/]+$/.test(req.path);
  if (fromRewrite && ["events", "clubs", "albums"].includes(share) && typeof id === "string" && /^[\w-]{1,64}$/.test(id)) {
    req.url = `/api/share/${share}/${id}`;
  }
  next();
});

// On Vercel the request is rewritten to /api; make sure routes always see the /api prefix.
app.use((req, res, next) => {
  if (!req.url.startsWith("/api")) {
    req.url = `/api${req.url === "/" ? "" : req.url}`;
  }
  next();
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.use(
  asyncHandler(async (req, res, next) => {
    await connectDB();
    next();
  })
);
app.use(authOptional);

app.use("/api/auth", authRoutes);
app.use("/api/me", meRoutes);
app.use("/api/clubs", clubRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/albums", albumRoutes);
app.use("/api/tickets", ticketRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/images", imageRoutes);
app.use("/api/share", shareRoutes);

app.use("/api", (req, res) => res.status(404).json({ message: "Not found" }));
app.use(errorHandler);

export default app;
