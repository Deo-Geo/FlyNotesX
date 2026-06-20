import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { findExistingDM } from "@/lib/dm";

// POST /api/friends/remove  body: { friendshipId }
// Delete the friendship (either direction, ACCEPTED or PENDING). Also delete any DM
// conversation between the two (type=DM with both as members) — cascades to messages
// and memberships. Return { ok: true }.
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
  const friendshipId =
    typeof (body as any)?.friendshipId === "string"
      ? ((body as any).friendshipId as string).trim()
      : "";
  if (!friendshipId) {
    return NextResponse.json(
      { error: "friendshipId is required" },
      { status: 400 }
    );
  }

  const fs = await db.friendship.findUnique({
    where: { id: friendshipId },
  });
  if (!fs) {
    return NextResponse.json(
      { error: "Friendship not found" },
      { status: 404 }
    );
  }
  if (fs.requesterId !== me.id && fs.receiverId !== me.id) {
    return NextResponse.json(
      { error: "Not part of this friendship" },
      { status: 403 }
    );
  }

  const otherId = fs.requesterId === me.id ? fs.receiverId : fs.requesterId;

  await db.$transaction(async (tx) => {
    await tx.friendship.delete({ where: { id: friendshipId } });
    const dm = await findExistingDM(tx, me.id, otherId);
    if (dm) {
      // Cascades to ConversationMember + Message via onDelete: Cascade.
      await tx.conversation.delete({ where: { id: dm.id } });
    }
  });

  return NextResponse.json({ ok: true });
}
