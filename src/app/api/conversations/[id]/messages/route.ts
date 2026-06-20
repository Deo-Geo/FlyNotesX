import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import type { ChatMessage } from "@/lib/types";

const SENDER_SELECT = {
  id: true,
  username: true,
  name: true,
  avatarColor: true,
} as const;

type MessageWithSender = {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  createdAt: Date;
  sender: {
    username: string;
    name: string | null;
    avatarColor: string;
  };
};

// Local helper: map a Message row + sender to ChatMessage.
function toChatMessage(m: MessageWithSender): ChatMessage {
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    senderUsername: m.sender.username,
    senderAvatarColor: m.sender.avatarColor,
    senderName: m.sender.name,
    content: m.content,
    createdAt: m.createdAt.toISOString(),
  };
}

// Validates that the caller is a member of the conversation. Returns the
// conversation row (with type) on success, or a NextResponse on failure.
async function authorizeConversation(
  conversationId: string,
  meId: string
): Promise<
  | { ok: true; conversation: { id: string; type: string } }
  | { ok: false; response: Response }
> {
  const conv = await db.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, type: true, members: { select: { userId: true } } },
  });
  if (!conv) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      ),
    };
  }
  if (!conv.members.some((m) => m.userId === meId)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Not a member of this conversation" },
        { status: 403 }
      ),
    };
  }
  return { ok: true, conversation: { id: conv.id, type: conv.type } };
}

// GET /api/conversations/[id]/messages?cursor=<iso>&limit=<n>
// Returns ChatMessage[] ordered newest-first (DESC), up to `limit` (default 50).
// If `cursor` is provided, only messages with createdAt < cursor are returned.
// 404 if conversation not found, 403 if not a member.
export async function GET(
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
      { error: "Conversation id is required" },
      { status: 400 }
    );
  }

  const auth = await authorizeConversation(id, me.id);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const cursorRaw = searchParams.get("cursor");
  const limitRaw = Number(searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 50;

  let cursorDate: Date | null = null;
  if (cursorRaw) {
    const parsed = new Date(cursorRaw);
    if (!isNaN(parsed.getTime())) cursorDate = parsed;
  }

  const messages = await db.message.findMany({
    where: {
      conversationId: id,
      ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { sender: { select: SENDER_SELECT } },
  });

  const result: ChatMessage[] = messages.map((m) =>
    toChatMessage(m as MessageWithSender)
  );
  return NextResponse.json(result);
}

// POST /api/conversations/[id]/messages  body: { content }
// Validate membership, content non-empty (max 4000). Save message. Return full
// ChatMessage (201). This route is the source of truth for persistence; the client
// ALSO emits via socket for real-time fan-out.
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
      { error: "Conversation id is required" },
      { status: 400 }
    );
  }

  const auth = await authorizeConversation(id, me.id);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const rawContent =
    typeof (body as any)?.content === "string" ? (body as any).content : "";
  const content = rawContent.trim();
  if (!content) {
    return NextResponse.json(
      { error: "Content cannot be empty" },
      { status: 400 }
    );
  }
  if (content.length > 4000) {
    return NextResponse.json(
      { error: "Content exceeds 4000 characters" },
      { status: 400 }
    );
  }

  const message = await db.message.create({
    data: {
      conversationId: id,
      senderId: me.id,
      content,
    },
    include: { sender: { select: SENDER_SELECT } },
  });

  return NextResponse.json(toChatMessage(message as MessageWithSender), {
    status: 201,
  });
}
