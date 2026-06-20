import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

// POST /api/friends/reject  body: { friendshipId }
// Delete the PENDING incoming friendship (receiverId=me). Return { ok: true }.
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
      { error: "Only the receiver can reject a friend request" },
      { status: 403 }
    );
  }
  if (fs.status !== "PENDING") {
    return NextResponse.json(
      { error: "Friendship is not pending" },
      { status: 400 }
    );
  }

  await db.friendship.delete({ where: { id: friendshipId } });
  return NextResponse.json({ ok: true });
}
