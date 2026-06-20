import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, toSafeUser } from "@/lib/session";
import type { ConversationSummary } from "@/lib/types";

const USER_SELECT = {
  id: true,
  email: true,
  username: true,
  name: true,
  avatarColor: true,
  bio: true,
} as const;

// GET /api/groups/[id]
// Return ConversationSummary with members list. 403 if not a member. 404 if not
// found or not a group.
export async function GET(
  _req: Request,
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

  const group = await db.conversation.findUnique({
    where: { id },
    include: {
      members: { include: { user: { select: USER_SELECT } } },
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: { sender: { select: { username: true } } },
      },
    },
  });
  if (!group || group.type !== "GROUP") {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  if (!group.members.some((m) => m.userId === me.id)) {
    return NextResponse.json(
      { error: "Not a member of this group" },
      { status: 403 }
    );
  }

  const lastMsg = group.messages[0];
  const summary: ConversationSummary = {
    id: group.id,
    type: "GROUP",
    name: group.name,
    description: group.description,
    ownerId: group.ownerId,
    memberCount: group.members.length,
    members: group.members.map((m) => toSafeUser(m.user)),
    lastMessage: lastMsg
      ? {
          content: lastMsg.content,
          createdAt: lastMsg.createdAt.toISOString(),
          senderUsername: lastMsg.sender.username,
        }
      : null,
    createdAt: group.createdAt.toISOString(),
  };

  return NextResponse.json(summary);
}

// DELETE /api/groups/[id]
// Only owner. Delete group + its messages + memberships (cascade). Return { ok: true }.
export async function DELETE(
  _req: Request,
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

  const group = await db.conversation.findUnique({
    where: { id },
    select: { id: true, type: true, ownerId: true },
  });
  if (!group || group.type !== "GROUP") {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  if (group.ownerId !== me.id) {
    return NextResponse.json(
      { error: "Only the owner can delete the group" },
      { status: 403 }
    );
  }

  // Cascade handles ConversationMember + Message.
  await db.conversation.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
