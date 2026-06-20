import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { findOrCreateDM } from "@/lib/dm";

// POST /api/friends/accept  body: { friendshipId }
// Set status ACCEPTED only if receiverId=me. Create a DM conversation (type DM) with
// both members if not exists. Return { status: "ACCEPTED", dmConversationId }.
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
  if (fs.receiverId !== me.id) {
    return NextResponse.json(
      { error: "Only the receiver can accept a friend request" },
      { status: 403 }
    );
  }
  if (fs.status === "ACCEPTED") {
    // Already accepted — return existing DM if any.
    const dm = await findOrCreateDM(db, fs.requesterId, fs.receiverId);
    return NextResponse.json({
      status: "ACCEPTED",
      dmConversationId: dm.id,
    });
  }
  if (fs.status !== "PENDING") {
    return NextResponse.json(
      { error: "Friendship is not pending" },
      { status: 400 }
    );
  }

  const result = await db.$transaction(async (tx) => {
    await tx.friendship.update({
      where: { id: friendshipId },
      data: { status: "ACCEPTED" },
    });
    const dm = await findOrCreateDM(tx, fs.requesterId, fs.receiverId);
    return { status: "ACCEPTED" as const, dmConversationId: dm.id };
  });

  return NextResponse.json(result);
}
