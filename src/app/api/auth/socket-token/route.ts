import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";

// Returns a token the client passes to the socket service to identify itself.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    userId: user.id,
    username: user.username,
    avatarColor: user.avatarColor,
  });
}
