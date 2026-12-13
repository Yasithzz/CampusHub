export const FIELD_TYPES = [
  ["text", "Short answer"],
  ["textarea", "Paragraph"],
  ["number", "Number"],
  ["email", "Email"],
  ["phone", "Phone number"],
  ["select", "Choice (drop-down)"],
];

let counter = 0;
/** A local key for a question row in the form (saved questions also keep their server id). */
export const newKey = () => `f${Date.now()}-${counter++}`;
