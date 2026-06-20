import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

// POST /api/groups/[id]/members  body: { userId }
// Only owner. userId must be a friend of owner. Add member role MEMBER. Return
// { ok: true }. 409 if already member.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { error: "Group id is required" },
      { status: 400 }
    );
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
      { error: "You are already a member" },
      { status: 409 }
    );
  }

  const group = await db.conversation.findUnique({
    where: { id },
    include: { members: { select: { userId: true } } },
  });
  if (!group || group.type !== "GROUP") {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  if (group.ownerId !== me.id) {
    return NextResponse.json(
      { error: "Only the owner can add members" },
      { status: 403 }
    );
  }
  if (group.members.some((m) => m.userId === userId)) {
    return NextResponse.json(
      { error: "User is already a member" },
      { status: 409 }
    );
  }

  // Must be friends with the owner (me).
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
      { error: "User must be a friend of the owner" },
      { status: 400 }
    );
  }

  await db.conversationMember.create({
    data: { conversationId: id, userId, role: "MEMBER" },
  });
  return NextResponse.json({ ok: true });
}

// DELETE /api/groups/[id]/members?userId=<id>
// Owner removes any member, OR a member removes themselves (leave). Return { ok: true }.
// If the removed user is the owner, promote the oldest remaining member to OWNER;
// if no members remain, delete the group + messages.
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { error: "Group id is required" },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const userId = (searchParams.get("userId") ?? "").trim();
  if (!userId) {
    return NextResponse.json(
      { error: "userId query parameter is required" },
      { status: 400 }
    );
  }

  const group = await db.conversation.findUnique({
    where: { id },
    include: {
      members: {
        orderBy: { joinedAt: "asc" },
        select: { id: true, userId: true, role: true, joinedAt: true },
      },
    },
  });
  if (!group || group.type !== "GROUP") {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  const isOwner = group.ownerId === me.id;
  const isSelf = userId === me.id;
  if (!isOwner && !isSelf) {
    return NextResponse.json(
      { error: "Only the owner can remove other members" },
      { status: 403 }
    );
  }

  const target = group.members.find((m) => m.userId === userId);
  if (!target) {
    return NextResponse.json(
      { error: "User is not a member of this group" },
      { status: 404 }
    );
  }

  await db.$transaction(async (tx) => {
    await tx.conversationMember.delete({ where: { id: target.id } });

    if (target.role === "OWNER") {
      const remaining = group.members.filter((m) => m.userId !== userId);
      if (remaining.length > 0) {
        const oldest = remaining[0]; // already ordered by joinedAt asc
        await tx.conversationMember.update({
          where: { id: oldest.id },
          data: { role: "OWNER" },
        });
        await tx.conversation.update({
          where: { id },
          data: { ownerId: oldest.userId },
        });
      } else {
        // No members remain — delete the group (cascade handles messages + memberships).
        await tx.conversation.delete({ where: { id } });
      }
    }
  });

  return NextResponse.json({ ok: true });
}
