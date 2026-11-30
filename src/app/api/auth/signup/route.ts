import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email";
import { hashPassword, isValidEmail, publicUser } from "@/lib/password";
import { getSession } from "@/lib/session";
import { sendNewSignupOtp } from "@/lib/signup-otp";

// Step 1 of signup: check the details and email a 6-digit OTP.
// The account is created in /api/auth/verify-otp (purpose "signup") once the code is correct.
export async function POST(req: NextRequest) {
  const { name, email, password } = await req.json();
  const cleanName = (name || "").trim();
  const cleanEmail = (email || "").trim().toLowerCase();

  if (!cleanName || !cleanEmail || !password) {
    return NextResponse.json({ error: "Name, email and password are required" }, { status: 400 });
  }
  if (!isValidEmail(cleanEmail)) {
    return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
  }

  const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });
  if (existing) {
    return NextResponse.json({ error: "An account already exists with this email. Please log in." }, { status: 409 });
  }

  const session = await getSession();

  // Same rule as login: if this deployment can't send email, don't lock people out — create the account directly.
  if (!isEmailConfigured()) {
    const user = await prisma.user.create({
      data: { name: cleanName, email: cleanEmail, passwordHash: hashPassword(password) },
    });
    session.userId = user.id;
    await session.save();
    return NextResponse.json({ success: true, user: publicUser(user) });
  }

  try {
    session.pendingSignup = await sendNewSignupOtp({ name: cleanName, email: cleanEmail, passwordHash: hashPassword(password) });
  } catch (err) {
    console.error("[auth] signup OTP email failed:", err);
    return NextResponse.json({ error: "Could not send OTP email. Please check the email address and try again." }, { status: 503 });
  }
  await session.save();

  return NextResponse.json({ success: true, otpRequired: true, purpose: "signup", email: cleanEmail });
}
