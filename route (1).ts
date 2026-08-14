import { NextRequest, NextResponse } from "next/server";
import { createSessionToken } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return NextResponse.json(
      { error: "ADMIN_PASSWORD is not set on the server — this app can't authenticate anyone until it is." },
      { status: 500 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const submitted = typeof body.password === "string" ? body.password : "";

  // Simple equality is fine here: both sides are bounded, human-typed
  // passwords, not attacker-controlled-length secrets where timing leaks
  // would meaningfully help a real attack — the actual defense against
  // brute-forcing this is that it's a real password, not this comparison.
  if (submitted !== adminPassword) {
    return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
  }

  const token = await createSessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set("ga4fix_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
    path: "/"
  });
  return res;
}
