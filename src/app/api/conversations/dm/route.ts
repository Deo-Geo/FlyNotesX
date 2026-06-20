import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { findOrCreateDM } from "@/lib/dm";

// POST /api/conversations/dm  body: { userId }
// Get-or-create DM conversation with that user. 403 if not friends (no ACCEPTED
// Friendship). 400 if userId === me. Returns { conversationId }.
export async function POST(req: Request) {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const userId =
    typeof (body as any)?.userId === "string"
      ? ((body as any).userId as string).trim()
      : "";
  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }
  if (userId === me.id) {
    return NextResponse.json(
      { error: "Cannot create a DM with yourself" },
      { status: 400 }
    );
  }

  const other = await db.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!other) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Must be friends (ACCEPTED in either direction).
  const fs = await db.friendship.findFirst({
    where: {
      status: "ACCEPTED",
      OR: [
        { requesterId: me.id, receiverId: userId },
        { requesterId: userId, receiverId: me.id },
      ],
    },
  });
  if (!fs) {
    return NextResponse.json(
      { error: "You can only DM friends" },
      { status: 403 }
    );
  }

  const dm = await findOrCreateDM(db, me.id, userId);
  return NextResponse.json({ conversationId: dm.id });
}
