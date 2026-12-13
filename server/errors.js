export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "That file is too large. The limit is 3 MB" });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Malformed request body" });
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: "That already exists" });
  }
  if (err.name === "ValidationError" || err.name === "CastError") {
    return res.status(400).json({ message: "Invalid data" });
  }
  if (err.name === "MongooseServerSelectionError" || err.message === "MONGODB_URI is not set") {
    console.error("Database connection problem:", err.message);
    return res.status(503).json({ message: "Cannot connect to the database" });
  }
  console.error(err);
  return res.status(500).json({ message: "Something went wrong on the server" });
}
