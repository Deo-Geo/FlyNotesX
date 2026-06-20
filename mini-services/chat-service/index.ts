// FlyNotes — chat-service (Socket.io mini-service)
//
// Configuration (env):
//   PORT          — HTTP port to listen on (default 3003). Render/Railway set this automatically.
//   CLIENT_ORIGIN — CORS origin(s) allowed to connect, comma-separated (default "*").
//                   In production set this to your Netlify URL, e.g. "https://flynotes.netlify.app".
//   SOCKET_PATH   — socket.io engine path (default "/socket.io" in production).
//                   The sandbox sets "/" in mini-services/chat-service/.env because the
//                   built-in Caddy gateway requires it for XTransformPort routing.
//   DATABASE_URL  — Prisma datasource URL (same DB as the Next.js app).
//
// Implements the SOCKET CONTRACT documented in worklog.md.

import { createServer } from "http";
import { Server, Socket } from "socket.io";
// Import the parent project's already-generated Prisma client via relative path.
// This avoids needing a separate `prisma generate` step inside the mini-service.
// (In a standalone deployment, run `prisma generate` in the service dir and
//  change this import to a normal `from "@prisma/client"` after adding it to
//  the service's own package.json — see DEPLOY.md.)
import { PrismaClient } from "../../node_modules/@prisma/client";

// -----------------------------------------------------------------------------
// Types (kept inline & consistent with src/lib/types.ts to avoid path-alias issues)
// -----------------------------------------------------------------------------
type ConversationType = "GLOBAL" | "DM" | "GROUP";

interface AuthenticatePayload {
  userId: string;
  username: string;
  avatarColor: string;
}

interface MessagePayload {
  conversationId: string;
  content: string;
}

interface TypingPayload {
  conversationId: string;
  isTyping: boolean;
}

interface JoinLeavePayload {
  conversationId: string;
}

interface RequestOnlineUsersPayload {
  conversationId: string;
}

interface SocketMessagePayload {
  id: string;
  conversationId: string;
  conversationType: ConversationType;
  senderId: string;
  senderUsername: string;
  senderAvatarColor: string;
  senderName: string | null;
  content: string;
  createdAt: string;
}

interface SocketTypingBroadcastPayload {
  conversationId: string;
  conversationType: ConversationType;
  userId: string;
  username: string;
  isTyping: boolean;
}

interface SocketPresencePayload {
  userId: string;
  username: string;
  online: boolean;
}

// Data we attach to every authenticated socket
interface SocketIdentity {
  userId: string;
  username: string;
  avatarColor: string;
  name: string | null;
}

// -----------------------------------------------------------------------------
// Prisma
// -----------------------------------------------------------------------------
const db = new PrismaClient();

// -----------------------------------------------------------------------------
// Conversation-type cache (in-memory, keyed by conversationId)
// Avoids repeated DB hits for typing/message events on hot conversations.
// -----------------------------------------------------------------------------
const conversationTypeCache = new Map<string, ConversationType>();

async function getConversationType(
  conversationId: string,
): Promise<ConversationType | null> {
  const cached = conversationTypeCache.get(conversationId);
  if (cached) return cached;

  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
    select: { type: true },
  });
  if (!conversation) return null;

  const type = conversation.type as ConversationType;
  // Simple bounded cache: cap at 5000 entries to avoid unbounded growth.
  if (conversationTypeCache.size > 5000) {
    // Evict the oldest entry (Map preserves insertion order)
    const firstKey = conversationTypeCache.keys().next().value;
    if (firstKey) conversationTypeCache.delete(firstKey);
  }
  conversationTypeCache.set(conversationId, type);
  return type;
}

// -----------------------------------------------------------------------------
// Identity map: socketId -> identity, used for presence & online-users queries
// -----------------------------------------------------------------------------
const socketIdentities = new Map<string, SocketIdentity>();

// Helper: count how many sockets are currently authenticated for a given userId
function countSocketsForUser(userId: string): number {
  let count = 0;
  for (const ident of socketIdentities.values()) {
    if (ident.userId === userId) count++;
  }
  return count;
}

// -----------------------------------------------------------------------------
// HTTP + Socket.io server
// -----------------------------------------------------------------------------
const PORT = parseInt(process.env.PORT || "3003", 10);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "*";
// Production default is the standard "/socket.io". The sandbox overrides this
// to "/" via mini-services/chat-service/.env (required by the Caddy gateway).
const SOCKET_PATH = process.env.SOCKET_PATH || "/socket.io";

const httpServer = createServer();
const io = new Server(httpServer, {
  path: SOCKET_PATH,
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST"],
  },
  pingTimeout: 60000,
  pingInterval: 25000,
});

io.on("connection", (socket: Socket) => {
  console.log(`[chat-service] socket connected: ${socket.id}`);

  // ---------------------------------------------------------------------------
  // authenticate { userId, username, avatarColor }
  // ---------------------------------------------------------------------------
  socket.on("authenticate", async (payload: AuthenticatePayload) => {
    try {
      const { userId, username, avatarColor } = payload ?? ({} as AuthenticatePayload);
      if (!userId || !username || typeof avatarColor !== "string") {
        socket.emit("error", {
          event: "authenticate",
          message: "Invalid authenticate payload",
        });
        return;
      }

      // Fetch the user's name (single DB hit, stored on socket.data for later use)
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { name: true },
      });

      const identity: SocketIdentity = {
        userId,
        username,
        avatarColor,
        name: user?.name ?? null,
      };
      socket.data.identity = identity;
      socketIdentities.set(socket.id, identity);

      // Join every conversation the user is a member of
      const memberships = await db.conversationMember.findMany({
        where: { userId },
        select: { conversationId: true },
      });
      const conversationIds: string[] = memberships.map((m) => m.conversationId);
      for (const conversationId of conversationIds) {
        socket.join(conversationId);
      }

      socket.emit("authenticated", {
        ok: true,
        conversations: conversationIds,
      });

      // Broadcast presence (online) to everyone
      const presence: SocketPresencePayload = {
        userId,
        username,
        online: true,
      };
      io.emit("presence", presence);

      console.log(
        `[chat-service] authenticated ${username} (${userId}) — joined ${conversationIds.length} rooms`,
      );
    } catch (err) {
      console.error("[chat-service] authenticate error:", err);
      socket.emit("error", {
        event: "authenticate",
        message: "Internal server error during authenticate",
      });
    }
  });

  // ---------------------------------------------------------------------------
  // message { conversationId, content }
  // ---------------------------------------------------------------------------
  socket.on("message", async (payload: MessagePayload) => {
    try {
      const identity = socket.data.identity as SocketIdentity | undefined;
      if (!identity) {
        socket.emit("error", {
          event: "message",
          message: "Not authenticated",
        });
        return;
      }

      const { conversationId, content } = payload ?? ({} as MessagePayload);
      if (!conversationId || typeof content !== "string") {
        socket.emit("error", {
          event: "message",
          message: "Invalid message payload",
        });
        return;
      }

      const trimmed = content.trim();
      if (trimmed.length === 0) {
        socket.emit("error", {
          event: "message",
          message: "Content cannot be empty",
        });
        return;
      }
      if (trimmed.length > 4000) {
        socket.emit("error", {
          event: "message",
          message: "Content exceeds 4000 characters",
        });
        return;
      }

      // Verify membership
      const membership = await db.conversationMember.findUnique({
        where: {
          conversationId_userId: {
            conversationId,
            userId: identity.userId,
          },
        },
        select: { id: true },
      });
      if (!membership) {
        socket.emit("error", {
          event: "message",
          message: "Not a member of this conversation",
        });
        return;
      }

      // Persist the message
      const created = await db.message.create({
        data: {
          conversationId,
          senderId: identity.userId,
          content: trimmed,
        },
      });

      // Look up conversation type (cached)
      const conversationType = await getConversationType(conversationId);
      if (!conversationType) {
        socket.emit("error", {
          event: "message",
          message: "Conversation not found",
        });
        return;
      }

      const messagePayload: SocketMessagePayload = {
        id: created.id,
        conversationId,
        conversationType,
        senderId: identity.userId,
        senderUsername: identity.username,
        senderAvatarColor: identity.avatarColor,
        senderName: identity.name,
        content: trimmed,
        createdAt: created.createdAt.toISOString(),
      };

      // Broadcast to the whole room (incl. sender — client dedups by id)
      io.to(conversationId).emit("message", messagePayload);
    } catch (err) {
      console.error("[chat-service] message error:", err);
      socket.emit("error", {
        event: "message",
        message: "Internal server error while handling message",
      });
    }
  });

  // ---------------------------------------------------------------------------
  // typing { conversationId, isTyping }
  // ---------------------------------------------------------------------------
  socket.on("typing", async (payload: TypingPayload) => {
    try {
      const identity = socket.data.identity as SocketIdentity | undefined;
      if (!identity) return;

      const { conversationId, isTyping } = payload ?? ({} as TypingPayload);
      if (!conversationId) return;

      const conversationType = await getConversationType(conversationId);
      if (!conversationType) return;

      const typingPayload: SocketTypingBroadcastPayload = {
        conversationId,
        conversationType,
        userId: identity.userId,
        username: identity.username,
        isTyping: !!isTyping,
      };

      // Broadcast to everyone in the room EXCEPT the sender
      socket.to(conversationId).emit("typing", typingPayload);
    } catch (err) {
      console.error("[chat-service] typing error:", err);
    }
  });

  // ---------------------------------------------------------------------------
  // join-room { conversationId }
  // ---------------------------------------------------------------------------
  socket.on("join-room", async (payload: JoinLeavePayload) => {
    try {
      const identity = socket.data.identity as SocketIdentity | undefined;
      if (!identity) {
        socket.emit("error", {
          event: "join-room",
          message: "Not authenticated",
        });
        return;
      }

      const { conversationId } = payload ?? ({} as JoinLeavePayload);
      if (!conversationId) {
        socket.emit("error", {
          event: "join-room",
          message: "Invalid join-room payload",
        });
        return;
      }

      const membership = await db.conversationMember.findUnique({
        where: {
          conversationId_userId: {
            conversationId,
            userId: identity.userId,
          },
        },
        select: { id: true },
      });
      if (!membership) {
        socket.emit("error", {
          event: "join-room",
          message: "Not a member of this conversation",
        });
        return;
      }

      socket.join(conversationId);
      console.log(
        `[chat-service] ${identity.username} joined room ${conversationId}`,
      );
    } catch (err) {
      console.error("[chat-service] join-room error:", err);
    }
  });

  // ---------------------------------------------------------------------------
  // leave-room { conversationId }
  // ---------------------------------------------------------------------------
  socket.on("leave-room", (payload: JoinLeavePayload) => {
    try {
      const { conversationId } = payload ?? ({} as JoinLeavePayload);
      if (!conversationId) return;
      socket.leave(conversationId);
      const identity = socket.data.identity as SocketIdentity | undefined;
      if (identity) {
        console.log(
          `[chat-service] ${identity.username} left room ${conversationId}`,
        );
      }
    } catch (err) {
      console.error("[chat-service] leave-room error:", err);
    }
  });

  // ---------------------------------------------------------------------------
  // request-online-users { conversationId }
  // ---------------------------------------------------------------------------
  socket.on(
    "request-online-users",
    async (payload: RequestOnlineUsersPayload) => {
      try {
        const { conversationId } = payload ?? ({} as RequestOnlineUsersPayload);
        if (!conversationId) {
          socket.emit("error", {
            event: "request-online-users",
            message: "Invalid request-online-users payload",
          });
          return;
        }

        // Fetch all sockets currently in the room and collect authenticated userIds
        const socketsInRoom = await io.in(conversationId).fetchSockets();
        const seen = new Set<string>();
        const userIds: string[] = [];
        for (const s of socketsInRoom) {
          const ident = (s.data?.identity ?? null) as SocketIdentity | null;
          if (ident && ident.userId && !seen.has(ident.userId)) {
            seen.add(ident.userId);
            userIds.push(ident.userId);
          }
        }

        socket.emit("online-users", {
          conversationId,
          userIds,
        });
      } catch (err) {
        console.error("[chat-service] request-online-users error:", err);
      }
    },
  );

  // ---------------------------------------------------------------------------
  // disconnect
  // ---------------------------------------------------------------------------
  socket.on("disconnect", () => {
    const identity = socketIdentities.get(socket.id);
    socketIdentities.delete(socket.id);

    if (!identity) {
      console.log(`[chat-service] socket disconnected: ${socket.id}`);
      return;
    }

    // If no other socket shares this userId, broadcast presence offline
    const remaining = countSocketsForUser(identity.userId);
    if (remaining === 0) {
      const presence: SocketPresencePayload = {
        userId: identity.userId,
        username: identity.username,
        online: false,
      };
      io.emit("presence", presence);
      console.log(
        `[chat-service] ${identity.username} went offline (last socket: ${socket.id})`,
      );
    } else {
      console.log(
        `[chat-service] ${identity.username} socket disconnected (${socket.id}); ${remaining} socket(s) remain`,
      );
    }
  });

  socket.on("error", (err: unknown) => {
    console.error(`[chat-service] socket error (${socket.id}):`, err);
  });
});

// -----------------------------------------------------------------------------
// Graceful shutdown
// -----------------------------------------------------------------------------
function shutdown(signal: string) {
  console.log(`[chat-service] received ${signal}, shutting down...`);
  io.close(() => {
    console.log("[chat-service] socket.io server closed");
    httpServer.close(() => {
      console.log("[chat-service] http server closed");
      db.$disconnect()
        .catch(() => {})
        .finally(() => process.exit(0));
    });
  });

  // Force-exit after 10s if graceful shutdown stalls
  setTimeout(() => {
    console.error("[chat-service] forced exit after shutdown timeout");
    process.exit(1);
  }, 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

httpServer.listen(PORT, () => {
  console.log(`[chat-service] Socket.io server listening on port ${PORT}`);
});
