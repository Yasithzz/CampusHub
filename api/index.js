// Vercel serverless entry point: every /api/* request is rewritten to this function
// (see vercel.json) and handled by the Express app.
import app from "../server/app.js";

export default app;