import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { findOrCreateDM } from "@/lib/dm";

// POST /api/friends/request  body: { userId }
// - If a reverse PENDING exists (other -> me), accept it instead (set status ACCEPTED)
//   and create a DM conversation between us. Return { friendshipId, status, dmConversationId? }.
// - Otherwise create Friendship requesterId=me, receiverId=userId, status=PENDING.
//   Return { friendshipId, status }.
// 404 if user not found. 409 if friendship already exists (ACCEPTED, or PENDING outgoing).
// 400 if userId === me.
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
      { error: "Cannot send a friend request to yourself" },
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

  // Look for any existing friendship in either direction.
  const existing = await db.friendship.findFirst({
    where: {
      OR: [
        { requesterId: me.id, receiverId: userId },
        { requesterId: userId, receiverId: me.id },
      ],
    },
  });

  if (existing) {
    if (existing.status === "ACCEPTED") {
      return NextResponse.json(
        { error: "Already friends" },
        { status: 409 }
      );
    }
    if (existing.status === "PENDING") {
      // Reverse PENDING (other -> me): accept it and create DM.
      if (existing.requesterId === userId && existing.receiverId === me.id) {
        const result = await db.$transaction(async (tx) => {
          const updated = await tx.friendship.update({
            where: { id: existing.id },
            data: { status: "ACCEPTED" },
          });
          const dm = await findOrCreateDM(tx, me.id, userId);
          return {
            friendshipId: updated.id,
            status: "ACCEPTED" as const,
            dmConversationId: dm.id,
          };
        });
        return NextResponse.json(result, { status: 201 });
      }
      // Outgoing PENDING already exists.
      return NextResponse.json(
        { error: "Friend request already pending" },
        { status: 409 }
      );
    }
    // DECLINED — fall through to create a fresh PENDING request, overwriting.
    // We delete the declined row and create a new pending.
    await db.friendship.delete({ where: { id: existing.id } });
  }

  const friendship = await db.friendship.create({
    data: {
      requesterId: me.id,
      receiverId: userId,
      status: "PENDING",
    },
  });

  return NextResponse.json(
    { friendshipId: friendship.id, status: "PENDING" },
    { status: 201 }
  );
}
