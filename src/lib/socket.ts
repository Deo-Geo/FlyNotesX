import { io, Socket } from "socket.io-client";
import type {
  SocketMessagePayload,
  SocketPresencePayload,
  SocketTypingPayload,
} from "@/lib/types";

let socket: Socket | null = null;

export interface SocketIdentity {
  userId: string;
  username: string;
  avatarColor: string;
}

// Production: set NEXT_PUBLIC_SOCKET_URL to your deployed chat-service origin
// (e.g. "https://flynotes-chat.onrender.com"). The client connects directly
// using the standard socket.io path ("/socket.io").
//
// Sandbox / local dev: leave it unset and the client falls back to a relative
// connection routed through the built-in gateway via XTransformPort=3003.
const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL;

const COMMON_OPTS = {
  transports: ["websocket", "polling"],
  forceNew: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000,
} as const;

export function getSocket(identity: SocketIdentity): Socket {
  if (socket && socket.connected) return socket;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  if (SOCKET_URL) {
    // Production — direct connection to the deployed chat-service.
    socket = io(SOCKET_URL, COMMON_OPTS);
  } else {
    // Sandbox — relative URL, gateway routes via XTransformPort query.
    socket = io("/?XTransformPort=3003", COMMON_OPTS);
  }

  socket.on("connect", () => {
    socket?.emit("authenticate", identity);
  });

  socket.on("disconnect", () => {
    // will auto-reconnect
  });

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export type { SocketMessagePayload, SocketPresencePayload, SocketTypingPayload };
