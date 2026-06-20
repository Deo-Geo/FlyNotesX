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

// POST /api/groups  body: { name, description?, memberIds: string[] }
// Create a GROUP conversation (type GROUP, name, description, ownerId=me). Create
// ConversationMember for me with role OWNER, and for each memberId (must be ACCEPTED
// friends with me) role MEMBER. Return ConversationSummary (with members). 400 if
// name empty or > 60 chars.
export async function POST(req: Request) {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Group name is required" }, { status: 400 });
  }
  if (name.length > 60) {
    return NextResponse.json(
      { error: "Group name must be 60 characters or fewer" },
      { status: 400 }
    );
  }
  const description =
    typeof body?.description === "string" ? body.description.trim() : null;
  if (description && description.length > 280) {
    return NextResponse.json(
      { error: "Description must be 280 characters or fewer" },
      { status: 400 }
    );
  }

  // Normalize member ids: dedupe, drop self and non-strings.
  const rawIds: unknown[] = Array.isArray(body?.memberIds)
    ? body.memberIds
    : [];
  const memberIds: string[] = Array.from(
    new Set(
      rawIds
        .filter(
          (id): id is string =>
            typeof id === "string" && id.trim().length > 0 && id !== me.id
        )
        .map((id) => id.trim())
    )
  );

  // Validate all memberIds are ACCEPTED friends of mine.
  if (memberIds.length > 0) {
    const accepted = await db.friendship.findMany({
      where: {
        status: "ACCEPTED",
        OR: [
          { requesterId: me.id, receiverId: { in: memberIds } },
          { requesterId: { in: memberIds }, receiverId: me.id },
        ],
      },
      select: { requesterId: true, receiverId: true },
    });
    const friendIds = new Set(
      accepted.map((f) =>
        f.requesterId === me.id ? f.receiverId : f.requesterId
      )
    );
    const notFriends = memberIds.filter((id) => !friendIds.has(id));
    if (notFriends.length > 0) {
      return NextResponse.json(
        { error: "All members must be friends with you" },
        { status: 400 }
      );
    }
  }

  const group = await db.conversation.create({
    data: {
      type: "GROUP",
      name,
      description,
      ownerId: me.id,
      members: {
        create: [
          { userId: me.id, role: "OWNER" },
          ...memberIds.map((id) => ({
            userId: id,
            role: "MEMBER" as const,
          })),
        ],
      },
    },
    include: {
      members: { include: { user: { select: USER_SELECT } } },
    },
  });

  const summary: ConversationSummary = {
    id: group.id,
    type: "GROUP",
    name: group.name,
    description: group.description,
    ownerId: group.ownerId,
    memberCount: group.members.length,
    members: group.members.map((m) => toSafeUser(m.user)),
    lastMessage: null,
    createdAt: group.createdAt.toISOString(),
  };

  return NextResponse.json(summary, { status: 201 });
}
