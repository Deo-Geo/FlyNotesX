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

// GET /api/conversations
// Returns ConversationSummary[] for all conversations the user is a member of.
// For DM: includes `peer` (SafeUser of the other member).
// For GROUP: includes `memberCount` and `members` (SafeUser[]).
// Sorted by lastMessage.createdAt desc (nulls last), then createdAt desc.
export async function GET() {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const memberships = await db.conversationMember.findMany({
    where: { userId: me.id },
    include: {
      conversation: {
        include: {
          members: { include: { user: { select: USER_SELECT } } },
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: { sender: { select: { username: true } } },
          },
        },
      },
    },
  });

  const summaries: ConversationSummary[] = memberships.map((m) => {
    const conv = m.conversation;
    const lastMsg = conv.messages[0];
    const summary: ConversationSummary = {
      id: conv.id,
      type: conv.type as ConversationSummary["type"],
      name: conv.name,
      description: conv.description,
      ownerId: conv.ownerId,
      lastMessage: lastMsg
        ? {
            content: lastMsg.content,
            createdAt: lastMsg.createdAt.toISOString(),
            senderUsername: lastMsg.sender.username,
          }
        : null,
      createdAt: conv.createdAt.toISOString(),
    };

    if (conv.type === "DM") {
      const peerMember = conv.members.find((mem) => mem.userId !== me.id);
      summary.peer = peerMember ? toSafeUser(peerMember.user) : undefined;
    } else if (conv.type === "GROUP") {
      summary.memberCount = conv.members.length;
      summary.members = conv.members.map((mem) => toSafeUser(mem.user));
    }

    return summary;
  });

  summaries.sort((a, b) => {
    const aT = a.lastMessage?.createdAt;
    const bT = b.lastMessage?.createdAt;
    if (aT && bT) return bT.localeCompare(aT);
    if (aT) return -1; // a has a message, b doesn't -> a first
    if (bT) return 1; // b has a message, a doesn't -> b first
    return b.createdAt.localeCompare(a.createdAt);
  });

  return NextResponse.json(summaries);
}
