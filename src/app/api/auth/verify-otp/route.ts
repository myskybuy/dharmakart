import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendWelcomeEmail } from "@/lib/email";
import { isValidEmail, publicUser } from "@/lib/password";
import { getSession } from "@/lib/session";
import { otpMatches, SIGNUP_MAX_ATTEMPTS } from "@/lib/signup-otp";

export async function POST(req: NextRequest) {
  const { email, otp, purpose } = await req.json();
  const cleanEmail = (email || "").trim().toLowerCase();
  const cleanOtp = (otp || "").trim();

  if (!cleanEmail || !isValidEmail(cleanEmail)) {
    return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
  }
  if (!cleanOtp) {
    return NextResponse.json({ error: "Please enter the OTP sent to your email" }, { status: 400 });
  }

  const session = await getSession();

  if (purpose === "signup") {
    const pending = session.pendingSignup;
    if (!pending || pending.email !== cleanEmail) {
      return NextResponse.json({ error: "Your signup session expired. Please fill the signup form again." }, { status: 400 });
    }
    if (pending.expiresAt < Date.now()) {
      return NextResponse.json({ error: "OTP has expired. Please request a new one." }, { status: 400 });
    }
    if (pending.attempts >= SIGNUP_MAX_ATTEMPTS) {
      return NextResponse.json({ error: "Too many wrong attempts. Please request a new OTP." }, { status: 400 });
    }
    if (!otpMatches(cleanOtp, pending.otpHash)) {
      session.pendingSignup = { ...pending, attempts: pending.attempts + 1 };
      await session.save();
      return NextResponse.json({ error: "Incorrect OTP. Please try again." }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      session.pendingSignup = undefined;
      await session.save();
      return NextResponse.json({ error: "An account already exists with this email. Please log in." }, { status: 409 });
    }
    const user = await prisma.user.create({
      data: { name: pending.name, email: cleanEmail, passwordHash: pending.passwordHash },
    });
    session.pendingSignup = undefined;
    session.userId = user.id;
    await session.save();
    sendWelcomeEmail(user).catch((err) => console.error("[auth] welcome email failed:", err));
    return NextResponse.json({ success: true, user: publicUser(user) });
  }

  const user = await prisma.user.findUnique({ where: { email: cleanEmail } });
  if (!user || !user.otpCode || !user.otpExpiresAt) {
    return NextResponse.json({ error: "No OTP request found. Please log in again." }, { status: 400 });
  }

  if (user.otpExpiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "OTP has expired. Please request a new one." }, { status: 400 });
  }

  if (user.otpCode !== cleanOtp) {
    return NextResponse.json({ error: "Incorrect OTP. Please try again." }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { otpCode: null, otpExpiresAt: null },
  });

  session.userId = user.id;
  await session.save();

  return NextResponse.json({ success: true, user: publicUser(user) });
}
