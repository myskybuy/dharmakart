import crypto from "crypto";
import { sendSignupOtpEmail } from "@/lib/email";
import { generateOtp } from "@/lib/password";
import type { SessionData } from "@/lib/session";

// Signup OTP: the pending signup (incl. a hash of the code) lives in the encrypted session cookie,
// so no user row exists until the email is verified.
export const SIGNUP_OTP_TTL_MS = 10 * 60 * 1000;
export const SIGNUP_RESEND_MS = 60 * 1000;
export const SIGNUP_MAX_ATTEMPTS = 5;

export const hashOtp = (code: string) => crypto.createHash("sha256").update(code.trim()).digest("hex");

export function otpMatches(code: string, otpHash: string) {
  const a = Buffer.from(hashOtp(code), "hex");
  const b = Buffer.from(otpHash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Creates a fresh code, stores it on the pending signup and emails it. Throws if the email fails. */
export async function sendNewSignupOtp(pending: Omit<NonNullable<SessionData["pendingSignup"]>, "otpHash" | "expiresAt" | "sentAt" | "attempts">) {
  const otp = generateOtp();
  await sendSignupOtpEmail({ name: pending.name, email: pending.email }, otp);
  const now = Date.now();
  return { ...pending, otpHash: hashOtp(otp), expiresAt: now + SIGNUP_OTP_TTL_MS, sentAt: now, attempts: 0 };
}
