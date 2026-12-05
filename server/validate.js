import { z } from "zod";
import { HttpError } from "./errors.js";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const isObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value));

export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join(".");
    throw new HttpError(400, field ? `${field}: ${issue.message}` : issue.message);
  }
  return result.data;
}

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
  password: z.string().min(6, "Password must be at least 6 characters").max(100),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required"),
  password: z.string().min(1, "Password is required"),
});

export const clubSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  description: z.string().max(2000).optional().default(""),
});

export const eventSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(150),
  description: z.string().max(2000).optional().default(""),
  eventDate: z.coerce.date({ invalid_type_error: "Enter a valid date and time" }),
  venue: z.string().trim().min(1, "Venue is required").max(150),
  capacity: z.coerce.number().int("Seats must be a whole number").min(1, "At least 1 seat").max(100000),
  clubId: objectId,
});

export const roleSchema = z.object({
  role: z.enum(["STUDENT", "CLUB_ADMIN", "SUPER_ADMIN"]),
});
