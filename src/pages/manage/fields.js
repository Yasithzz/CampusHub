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

// Ready-made registration questions, offered as suggestions while the club admin types.
export const COMMON_QUESTIONS = [
  { label: "Faculty", type: "text" },
  { label: "Degree programme", type: "text" },
  { label: "Year of study", type: "select", options: ["1st year", "2nd year", "3rd year", "4th year"] },
  { label: "Batch", type: "text" },
  { label: "Phone number", type: "phone" },
  { label: "WhatsApp number", type: "phone" },
  { label: "Emergency contact number", type: "phone" },
  { label: "NIC number", type: "text" },
  { label: "Gender", type: "select", options: ["Male", "Female", "Prefer not to say"] },
  { label: "T-shirt size", type: "select", options: ["XS", "S", "M", "L", "XL", "XXL"] },
  { label: "Meal preference", type: "select", options: ["Vegetarian", "Non-vegetarian", "Vegan"] },
  { label: "Dietary requirements or allergies", type: "textarea" },
  { label: "Do you have a laptop?", type: "select", options: ["Yes", "No"] },
  { label: "Do you need transport?", type: "select", options: ["Yes", "No"] },
  { label: "Team name", type: "text" },
  { label: "Team members", type: "textarea" },
  { label: "Previous experience", type: "textarea" },
  { label: "Why do you want to join?", type: "textarea" },
  { label: "Personal email", type: "email" },
  { label: "GitHub or portfolio link", type: "text" },
  { label: "Number of guests", type: "number" },
  { label: "Any questions for us?", type: "textarea" },
];

/** Student ID is asked on every registration, so it should not be added as a question. */
export const isStudentIdLabel = (label) => /^\s*student\s*(id|no|number)\b/i.test(label);

/**
 * Suggestions for what the admin is typing, like a phone keyboard's word suggestions:
 * questions starting with the text first, then ones with words starting with each typed word.
 */
export function suggestQuestions(text, pool, exclude = [], limit = 5) {
  const typed = text.trim().toLowerCase();
  const taken = new Set(exclude.map((l) => l.trim().toLowerCase()));
  const words = typed.split(/\s+/).filter(Boolean);
  const scored = [];
  const seen = new Set();
  for (const q of pool) {
    const label = q.label.toLowerCase();
    if (seen.has(label) || taken.has(label) || label === typed) continue;
    seen.add(label);
    const labelWords = label.split(/[\s/-]+/);
    let score;
    if (!typed) score = 3;
    else if (label.startsWith(typed)) score = 0;
    else if (words.every((w) => labelWords.some((lw) => lw.startsWith(w)))) score = 1;
    else if (label.includes(typed)) score = 2;
    else continue;
    scored.push({ q, score });
  }
  return scored
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((s) => s.q);
}
