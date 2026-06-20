import { NextResponse } from "next/server";

// Tells the client whether the Google OAuth provider is configured, so the
// AuthScreen can show/enable the "Continue with Google" button accordingly.
export async function GET() {
  return NextResponse.json({
    google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  });
}
