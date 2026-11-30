import { SessionOptions, getIronSession } from "iron-session";
import { cookies } from "next/headers";

export interface SessionData {
  userId?: number;
  isAdmin?: boolean;
  /** Signup waiting for its email OTP. The account is created only after the code is verified. */
  pendingSignup?: {
    name: string;
    email: string;
    passwordHash: string;
    otpHash: string;
    expiresAt: number;
    sentAt: number;
    attempts: number;
  };
}

export const sessionOptions: SessionOptions = {
  password: process.env.SESSION_SECRET || "dharmakart-dev-secret-change-in-production",
  cookieName: "dharmakart_session",
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  },
};

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), sessionOptions);
}
