import crypto from "node:crypto";

// PayHere (https://www.payhere.lk), the payment gateway for ticket sales.
// Set PAYHERE_MERCHANT_ID and PAYHERE_MERCHANT_SECRET to take payments. They come from the
// PayHere sandbox (sandbox.payhere.lk) while testing; set PAYHERE_LIVE=1 only with live keys.
// Without them, payments are off, except in development and tests, where a "test payment"
// button stands in for the gateway so the ticket flow can be tried end to end.

const CHECKOUT_URL = {
  sandbox: "https://sandbox.payhere.lk/pay/checkout",
  live: "https://www.payhere.lk/pay/checkout",
};

export function payhereConfig() {
  const merchantId = process.env.PAYHERE_MERCHANT_ID?.trim();
  const secret = process.env.PAYHERE_MERCHANT_SECRET?.trim();
  if (!merchantId || !secret) return null;
  const live = process.env.PAYHERE_LIVE === "1";
  return { merchantId, secret, live, checkoutUrl: live ? CHECKOUT_URL.live : CHECKOUT_URL.sandbox };
}

/** Test payments: only without a real gateway, and never in production unless asked for. */
export const demoPaymentsAllowed = () =>
  !payhereConfig() && (process.env.NODE_ENV !== "production" || process.env.PAYMENTS_DEMO === "1");

const md5 = (text) => crypto.createHash("md5").update(text).digest("hex").toUpperCase();

/** Amounts as PayHere wants them: two decimals, no thousands separator. */
export const formatAmount = (amount) => Number(amount).toFixed(2);

/** The fields of the form the browser posts to PayHere's checkout page. */
export function payhereCheckout(config, { orderId, amount, currency, items, user, phone, returnUrl, cancelUrl, notifyUrl }) {
  const total = formatAmount(amount);
  const [firstName, ...rest] = String(user.name).trim().split(/\s+/);
  return {
    url: config.checkoutUrl,
    fields: {
      merchant_id: config.merchantId,
      return_url: returnUrl,
      cancel_url: cancelUrl,
      notify_url: notifyUrl,
      order_id: orderId,
      items: items.slice(0, 100),
      currency,
      amount: total,
      first_name: firstName || "Student",
      last_name: rest.join(" ") || "-",
      email: user.email,
      phone,
      address: "CampusHub",
      city: "Colombo",
      country: "Sri Lanka",
      hash: md5(`${config.merchantId}${orderId}${total}${currency}${md5(config.secret)}`),
    },
  };
}

/** True when a payment notification really comes from PayHere for this merchant. */
export function verifyPayhereNotice(config, body) {
  const { merchant_id, order_id, payhere_amount, payhere_currency, status_code, md5sig } = body ?? {};
  if (!merchant_id || !order_id || !md5sig || String(merchant_id) !== config.merchantId) return false;
  const expected = md5(`${merchant_id}${order_id}${payhere_amount}${payhere_currency}${status_code}${md5(config.secret)}`);
  const given = String(md5sig).toUpperCase();
  return expected.length === given.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

/** A ticket code: 20 characters, hard to guess, easy to read out (no 0/O or 1/I). */
export function newTicketCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(20);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
