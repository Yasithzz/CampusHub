import { z } from "zod";
import { HttpError } from "./errors.js";
import { FIELD_TYPES } from "./models/Event.js";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const isObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value));

// Names people see in error messages, instead of the field names used in code.
const LABELS = {
  name: "Name",
  email: "Email",
  studentId: "Student ID",
  password: "Password",
  currentPassword: "Current password",
  newPassword: "New password",
  description: "Description",
  contactEmail: "Contact email",
  coverImageId: "Cover image",
  logoImageId: "Club logo",
  title: "Event title",
  eventDate: "Date and time",
  endDate: "End time",
  reason: "Reason",
  venue: "Venue",
  capacity: "Maximum registrations",
  registrationDeadline: "Registration closing time",
  imageId: "Image",
  clubId: "Club",
  eventId: "Event",
  caption: "Caption",
  role: "Role",
  clubIds: "Clubs",
  fields: "Questions",
  label: "Question",
  type: "Answer type",
  options: "Options",
  photoIds: "Photos",
  ticketTypes: "Ticket types",
  price: "Ticket price",
  quantity: "Number of tickets",
  items: "Tickets",
  phone: "Phone number",
  code: "Ticket code",
  userIds: "Scanners",
};

/** Turns the first validation problem into a plain sentence, e.g. "Contact email is required". */
function describeIssue(issue) {
  const path = issue.path;
  const key = [...path].reverse().find((p) => typeof p === "string");
  const label = LABELS[key] ?? "This field";
  const questionIndex = path[0] === "fields" && typeof path[1] === "number" ? path[1] : null;
  const prefix = questionIndex !== null ? `Question ${questionIndex + 1}: ` : "";

  if (issue.code === "invalid_type" && (issue.received === "undefined" || issue.received === "null")) {
    return `${prefix}${label} is required`;
  }
  if (issue.code === "invalid_type" || issue.message === "Invalid id" || issue.code === "invalid_enum_value") {
    return `${prefix}${label} is not valid`;
  }
  // Messages written in the schemas below are already plain sentences.
  return `${prefix}${issue.message}`;
}

export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) throw new HttpError(400, describeIssue(result.error.issues[0]));
  return result.data;
}

const nameSchema = z.string().trim().min(1, "Name is required").max(100);
const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email").max(200);
const passwordSchema = (what) =>
  z.string().min(6, `${what} must be at least 6 characters`).max(100, `${what} can be at most 100 characters`);

export const STUDENT_ID_PATTERN = /^[A-Za-z0-9/]+$/;

const studentIdSchema = z
  .string({ required_error: "Student ID is required" })
  .trim()
  .min(1, "Student ID is required")
  .max(30, "Student ID can be at most 30 characters")
  .regex(STUDENT_ID_PATTERN, "Student ID can only contain letters, numbers and /")
  .transform((id) => id.toUpperCase());

export const registerSchema = z.object({
  name: nameSchema,
  studentId: studentIdSchema,
  email: emailSchema,
  password: passwordSchema("Password"),
});

export const profileSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  // Empty means "no student ID" (allowed only for admin accounts).
  studentId: z.union([z.literal(""), studentIdSchema]).optional().default(""),
  // Needed only when the email changes.
  currentPassword: z.string().max(100).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(100),
  newPassword: passwordSchema("New password"),
});

export const notificationSettingsSchema = z
  .object({
    newEvents: z.boolean(),
    eventUpdates: z.boolean(),
    registrations: z.boolean(),
    reminders: z.boolean(),
    clubActivity: z.boolean(),
  })
  .partial();

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetCodeSchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email"),
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
  resetToken: z.string().min(20, "Start again: the reset link is not valid").max(200),
  newPassword: passwordSchema("New password"),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required"),
  password: z.string().min(1, "Password is required"),
});

// Empty strings and null from forms mean "not given".
const blankToUndefined = (v) => (v === "" || v === null ? undefined : v);
const optionalDate = z.preprocess(
  blankToUndefined,
  z.coerce.date({ invalid_type_error: "Enter a valid date and time" }).optional()
);

export const clubSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  description: z
    .string()
    .trim()
    .min(10, "Write a short description of the club (at least 10 characters)")
    .max(2000),
  contactEmail: z.string().trim().toLowerCase().email("Enter a valid contact email").max(200),
  coverImageId: objectId,
  // Optional square logo; null removes it.
  logoImageId: z.preprocess((v) => (v === "" ? null : v), objectId.nullable().optional()),
  kind: z.enum(["events", "photos"], { message: "Choose what the club does" }).optional().default("events"),
});

// When editing a club the cover picture can stay as it is.
export const clubUpdateSchema = clubSchema.extend({
  coverImageId: objectId.optional(),
  // Left out: keep the club's type.
  kind: z.enum(["events", "photos"], { message: "Choose what the club does" }).optional(),
  // Left out: keep the setting.
  albumComments: z.boolean().optional(),
});

const albumPhotoSchema = z.object({
  imageId: objectId,
  caption: z.string().trim().max(200, "Keep captions under 200 characters").optional().default(""),
});

export const albumSchema = z.object({
  clubId: objectId,
  title: z.string().trim().min(1, "Give the album a title").max(100),
  description: z.string().trim().max(1000).optional().default(""),
  eventId: z.preprocess(blankToUndefined, objectId.optional()),
  photos: z.array(albumPhotoSchema).min(1, "Add at least one photo").max(50, "Add at most 50 photos at a time"),
});

export const albumUpdateSchema = z.object({
  title: z.string().trim().min(1, "Give the album a title").max(100),
  description: z.string().trim().max(1000).optional().default(""),
  // null or "" removes the event.
  eventId: z.preprocess((v) => (v === "" ? null : v), objectId.nullable().optional()),
  coverPhotoId: objectId.optional(),
});

export const albumPhotosSchema = z.object({
  photos: z.array(albumPhotoSchema).min(1, "Add at least one photo").max(50, "Add at most 50 photos at a time"),
});

export const albumCommentSchema = z.object({
  text: z
    .string({ message: "Write a comment" })
    .trim()
    .min(1, "Write a comment")
    .max(500, "Keep comments under 500 characters"),
});

export const galleryItemSchema = z.object({
  imageId: objectId,
  caption: z.string().trim().max(200).optional().default(""),
  eventId: z.preprocess(blankToUndefined, objectId.optional()),
});

const fieldSchema = z
  .object({
    id: objectId.optional(),
    label: z.string().trim().min(1, "Every question needs a label").max(120),
    type: z.enum(FIELD_TYPES),
    required: z.boolean().optional().default(false),
    options: z.array(z.string().trim().min(1).max(100)).max(30).optional().default([]),
  })
  .refine((f) => f.type !== "select" || f.options.length >= 2, {
    message: "A choice question needs at least 2 options",
    path: ["options"],
  });

const MAX_EVENT_DAYS = 14;

/** The end time, when given, must come after the start and within two weeks of it. */
function checkEnd(d, ctx) {
  if (!d.endDate) return;
  if (d.endDate <= d.eventDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "The event must end after it starts", path: ["endDate"] });
  } else if (d.endDate - d.eventDate > MAX_EVENT_DAYS * 86400000) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `An event can last at most ${MAX_EVENT_DAYS} days`, path: ["endDate"] });
  }
}

export const MAX_EVENT_PHOTOS = 8;

export const MAX_ADMITS = 20;

const ticketTypeSchema = z.object({
  id: z.preprocess(blankToUndefined, objectId.optional()),
  title: z.string().trim().min(1, "Give each ticket type a name, e.g. Single or Couple package").max(60, "Keep ticket names under 60 characters"),
  price: z.coerce
    .number({ invalid_type_error: "Enter a price for each ticket type" })
    .min(1, "Ticket prices must be at least LKR 1")
    .max(1000000, "Ticket prices must be under LKR 1,000,000")
    .transform((n) => Math.round(n * 100) / 100),
  admits: z.coerce
    .number({ invalid_type_error: "Enter how many people each ticket lets in" })
    .int("People per ticket must be a whole number")
    .min(1, "Each ticket must let in at least 1 person")
    .max(MAX_ADMITS, `One ticket can let in at most ${MAX_ADMITS} people`)
    .optional()
    .default(1),
  limit: z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ invalid_type_error: "Enter a number of tickets" })
      .int("Ticket limits must be whole numbers")
      .min(1, "A ticket limit must be at least 1")
      .max(100000)
      .optional()
  ),
});

export const eventSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(150),
    description: z.string().max(2000).optional().default(""),
    eventDate: z.coerce.date({ invalid_type_error: "Enter a valid date and time" }),
    endDate: optionalDate,
    venue: z.string().trim().min(1, "Venue is required").max(150),
    capacity: z.coerce
      .number()
      .int("Maximum registrations must be a whole number")
      .min(1, "Allow at least 1 registration")
      .max(100000),
    registrationDeadline: optionalDate,
    imageId: z.preprocess(blankToUndefined, objectId.optional()),
    fields: z.array(fieldSchema).max(15, "Add at most 15 questions").optional().default([]),
    photoIds: z.array(objectId).max(MAX_EVENT_PHOTOS, `Add at most ${MAX_EVENT_PHOTOS} more photos`).optional().default([]),
    ticketed: z.boolean().optional().default(false),
    ticketTypes: z.array(ticketTypeSchema).max(6, "Add at most 6 ticket types").optional().default([]),
    clubId: objectId,
  })
  .refine((d) => !d.ticketed || d.ticketTypes.length > 0, {
    message: "Add at least one ticket type with its price",
    path: ["ticketTypes"],
  })
  .refine((d) => !d.registrationDeadline || d.registrationDeadline <= d.eventDate, {
    message: "Registration must close before the event starts",
    path: ["registrationDeadline"],
  })
  .superRefine(checkEnd);

export const registrationWindowSchema = z
  .object({
    closeNow: z.boolean().optional(),
    registrationDeadline: optionalDate,
  })
  .refine((d) => d.closeNow || d.registrationDeadline, { message: "Choose when registration should close" });

const reasonSchema = z.string().trim().max(300, "Keep the reason under 300 characters").optional().default("");

export const cancelEventSchema = z.object({ reason: reasonSchema });

export const postponeEventSchema = z
  .object({
    eventDate: z.coerce.date({ required_error: "Choose the new date and time", invalid_type_error: "Enter a valid date and time" }),
    endDate: optionalDate,
    registrationDeadline: optionalDate,
    reason: reasonSchema,
  })
  .refine((d) => !d.registrationDeadline || d.registrationDeadline <= d.eventDate, {
    message: "Registration must close before the event starts",
    path: ["registrationDeadline"],
  })
  .superRefine(checkEnd);

// Student IDs: letters, numbers and forward slashes only (e.g. IT21004567 or 2021/CS/045).
export const answersSchema = z.object({
  // Only for older accounts that were created before student IDs were collected.
  studentId: studentIdSchema.optional(),
  answers: z.record(z.string(), z.union([z.string(), z.number()])).optional().default({}),
});

// Club admins are made by adding someone to a club, not by picking the role.
export const roleSchema = z
  .object({
    role: z
      .string()
      .refine((role) => ["STUDENT", "CLUB_ADMIN", "SUPER_ADMIN"].includes(role), {
        message: "Choose Student, Club admin or Super admin",
      }),
    // The clubs a club admin runs. Required, and only used, for CLUB_ADMIN.
    clubIds: z.array(objectId).max(100).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.role === "CLUB_ADMIN" && !value.clubIds?.length) {
      ctx.addIssue({ code: "custom", path: ["clubIds"], message: "Choose at least one club for this club admin" });
    }
  });

export const clubAdminSchema = z.object({ userId: objectId });

export const featureSchema = z.object({ featured: z.boolean() });

export const liveSchema = z.object({ live: z.boolean() });

export const rankingPeriodSchema = z.enum(["month", "all"]).catch("month");

export const checkoutSchema = z.object({
  eventId: objectId,
  items: z
    .array(z.object({ typeId: objectId, quantity: z.coerce.number().int().min(0).max(10) }))
    .min(1, "Choose at least one ticket")
    .max(6),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{9,16}$/, "Enter a valid phone number, e.g. 0771234567"),
});

export const ticketCheckSchema = z.object({
  eventId: objectId,
  code: z.string().trim().min(4, "Enter the ticket code").max(120),
});

export const scannersSchema = z.object({
  userIds: z.array(objectId).max(30, "Choose at most 30 scanners"),
});
