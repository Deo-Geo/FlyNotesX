"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSocket, disconnectSocket } from "@/lib/socket";
import { useAppStore } from "@/lib/store";
import { queryKeys } from "@/lib/api";
import type {
  ChatMessage,
  ConversationSummary,
  SocketMessagePayload,
} from "@/lib/types";

interface UseChatSocketArgs {
  user:
    | { id: string; username: string; avatarColor: string }
    | null
    | undefined;
}

export function useChatSocket({ user }: UseChatSocketArgs) {
  const queryClient = useQueryClient();
  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const activeIdRef = useRef<string | null>(null);

  // Keep activeIdRef in sync with the store
  const activeConversationId = useAppStore((s) => s.activeConversationId);
  useEffect(() => {
    activeIdRef.current = activeConversationId;
  }, [activeConversationId]);

  const setOnline = useAppStore((s) => s.setOnline);
  const setOnlineBatch = useAppStore((s) => s.setOnlineBatch);
  const setTyping = useAppStore((s) => s.setTyping);

  useEffect(() => {
    if (!user) return;
    const socket = getSocket({
      userId: user.id,
      username: user.username,
      avatarColor: user.avatarColor,
    });

    const onMessage = (payload: SocketMessagePayload) => {
      const me = userRef.current;
      const cid = payload.conversationId;

      // Update messages cache. NOTE: the messages query is an *infinite* query,
      // so its data shape is { pages: ChatMessage[][], pageParams: ... }.
      // Each page is newest-first; pages[0] is the newest page.
      const key = queryKeys.messages(cid);
      queryClient.setQueryData(key, (old: any) => {
        if (!old || !Array.isArray(old.pages) || old.pages.length === 0) {
          return old;
        }
        // Dedup by id across all pages
        if (old.pages.some((p: ChatMessage[]) => p.some((m) => m.id === payload.id))) {
          return old;
        }
        const confirmed: ChatMessage = {
          id: payload.id,
          conversationId: payload.conversationId,
          senderId: payload.senderId,
          senderUsername: payload.senderUsername,
          senderAvatarColor: payload.senderAvatarColor,
          senderName: payload.senderName,
          content: payload.content,
          createdAt: payload.createdAt,
        };
        const pages = old.pages.map((p: ChatMessage[]) => [...p]);
        // If it's my own message, replace a matching pending temp message in place
        if (me && payload.senderId === me.id) {
          const idx = pages[0].findIndex(
            (m: ChatMessage) =>
              m.id.startsWith("temp-") &&
              m.content === payload.content &&
              m.senderId === me.id
          );
          if (idx >= 0) {
            pages[0][idx] = confirmed;
            return { ...old, pages };
          }
        }
        pages[0] = [confirmed, ...pages[0]];
        return { ...old, pages };
      });

      // Bump conversations list: update lastMessage + move to top
      queryClient.setQueryData<ConversationSummary[]>(
        queryKeys.conversations,
        (prev) => {
          if (!prev) return prev;
          const idx = prev.findIndex((c) => c.id === cid);
          if (idx < 0) return prev;
          const updated: ConversationSummary = {
            ...prev[idx],
            lastMessage: {
              content: payload.content,
              createdAt: payload.createdAt,
              senderUsername: payload.senderUsername,
            },
          };
          const next = [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
          return next;
        }
      );
    };

    const onTyping = (payload: {
      conversationId: string;
      userId: string;
      username: string;
      isTyping: boolean;
    }) => {
      setTyping(
        payload.conversationId,
        payload.userId,
        payload.username,
        payload.isTyping
      );
    };

    const onPresence = (payload: {
      userId: string;
      online: boolean;
    }) => {
      setOnline(payload.userId, payload.online);
    };

    const onAuthenticated = (data: { ok: boolean; conversations: string[] }) => {
      // Request online users for the active conversation if any
      const cid = activeIdRef.current;
      if (cid) {
        socket.emit("request-online-users", { conversationId: cid });
      }
    };

    const onOnlineUsers = (data: {
      conversationId: string;
      userIds: string[];
    }) => {
      setOnlineBatch(data.userIds);
    };

    const onReconnect = () => {
      // Re-authenticate after reconnect
      const me = userRef.current;
      if (me) {
        socket.emit("authenticate", {
          userId: me.id,
          username: me.username,
          avatarColor: me.avatarColor,
        });
      }
    };

    socket.on("message", onMessage);
    socket.on("typing", onTyping);
    socket.on("presence", onPresence);
    socket.on("authenticated", onAuthenticated);
    socket.on("online-users", onOnlineUsers);
    socket.io.on("reconnect", onReconnect);

    return () => {
      socket.off("message", onMessage);
      socket.off("typing", onTyping);
      socket.off("presence", onPresence);
      socket.off("authenticated", onAuthenticated);
      socket.off("online-users", onOnlineUsers);
      socket.io.off("reconnect", onReconnect);
      // Do not fully disconnect here; the singleton stays for the session.
      // Full disconnect happens on logout via disconnectSocket().
    };
  }, [user?.id, queryClient, setOnline, setOnlineBatch, setTyping]);

  // When active conversation changes, request its online users
  useEffect(() => {
    if (!user || !activeConversationId) return;
    const socket = getSocket({
      userId: user.id,
      username: user.username,
      avatarColor: user.avatarColor,
    });
    if (socket.connected) {
      socket.emit("request-online-users", {
        conversationId: activeConversationId,
      });
    }
  }, [user, activeConversationId]);
}

// Helper to send a message optimistically via socket
export function sendSocketMessage(
  user: { id: string; username: string; avatarColor: string; name?: string | null },
  conversationId: string,
  content: string
) {
  const socket = getSocket({
    userId: user.id,
    username: user.username,
    avatarColor: user.avatarColor,
  });
  const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // Optimistic entry is added by the caller into the cache; here we just emit.
  socket.emit("message", { conversationId, content });
  return tempId;
}
