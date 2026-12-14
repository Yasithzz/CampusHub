import nodemailer from "nodemailer";

// Email goes out through an SMTP account, by default Gmail with an app password:
// SMTP_USER and SMTP_PASS, plus SMTP_HOST / SMTP_PORT for another provider and MAIL_FROM to
// change the sender's name. Without them, outside production, mail is kept in `outbox` and
// printed to the console instead, so development and tests need no mail account.
export const outbox = [];

let transport = null;

export function mailConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

/** Whether email can be sent at all: through SMTP, or to the console outside production. */
export const canSendMail = () => mailConfigured() || process.env.NODE_ENV !== "production";

function smtp() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

export async function sendMail({ to, subject, text, html }) {
  if (!mailConfigured()) {
    if (process.env.NODE_ENV === "production") throw new Error("Email is not set up");
    outbox.push({ to, subject, text });
    if (!process.env.NODE_TEST_CONTEXT) {
      console.log(`[mail to ${to}] ${subject}\n${text}`);
    }
    return;
  }
  await smtp().sendMail({
    from: process.env.MAIL_FROM || `CampusHub <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
    html,
  });
}
