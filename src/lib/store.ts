import { create } from "zustand";
import { useMemo } from "react";
import type { ConversationType } from "@/lib/types";

export interface TypingEntry {
  username: string;
  ts: number;
}

interface AppState {
  // Active conversation
  activeConversationId: string | null;
  activeConversationType: ConversationType | null;
  setActive: (
    conversationId: string | null,
    type: ConversationType | null
  ) => void;

  // Mobile sidebar
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;

  // Dialogs
  friendsOpen: boolean;
  setFriendsOpen: (open: boolean) => void;
  createGroupOpen: boolean;
  setCreateGroupOpen: (open: boolean) => void;
  groupInfoOpen: boolean;
  setGroupInfoOpen: (open: boolean) => void;

  // Presence — global map of userId -> online
  online: Record<string, boolean>;
  setOnline: (userId: string, online: boolean) => void;
  setOnlineBatch: (userIds: string[]) => void;
  clearOnline: () => void;

  // Typing — conversationId -> userId -> entry
  typing: Record<string, Record<string, TypingEntry>>;
  setTyping: (
    conversationId: string,
    userId: string,
    username: string,
    isTyping: boolean
  ) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeConversationId: null,
  activeConversationType: null,
  setActive: (conversationId, type) =>
    set({ activeConversationId: conversationId, activeConversationType: type }),

  sidebarOpen: false,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

  friendsOpen: false,
  setFriendsOpen: (friendsOpen) => set({ friendsOpen }),
  createGroupOpen: false,
  setCreateGroupOpen: (createGroupOpen) => set({ createGroupOpen }),
  groupInfoOpen: false,
  setGroupInfoOpen: (groupInfoOpen) => set({ groupInfoOpen }),

  online: {},
  setOnline: (userId, online) =>
    set((s) => {
      if (s.online[userId] === online) return s;
      return { online: { ...s.online, [userId]: online } };
    }),
  setOnlineBatch: (userIds) =>
    set((s) => {
      const next = { ...s.online };
      for (const id of userIds) next[id] = true;
      return { online: next };
    }),
  clearOnline: () => set({ online: {} }),

  typing: {},
  setTyping: (conversationId, userId, username, isTyping) =>
    set((s) => {
      const conv = { ...(s.typing[conversationId] ?? {}) };
      if (isTyping) {
        conv[userId] = { username, ts: Date.now() };
      } else {
        delete conv[userId];
      }
      const next = { ...s.typing, [conversationId]: conv };
      return { typing: next };
    }),
}));

// Selector helper: typing users for the active conversation (excluding self),
// cleaned of stale entries older than 6s. Memoized to keep a stable reference.
export function useTypingUsers(
  conversationId: string | null,
  selfId: string | undefined
) {
  const typingMap = useAppStore((s) =>
    conversationId ? s.typing[conversationId] : undefined
  );
  return useMemo(() => {
    if (!typingMap) return [] as string[];
    const now = Date.now();
    return Object.entries(typingMap)
      .filter(([uid, e]) => uid !== selfId && now - e.ts < 6000)
      .map(([, e]) => e.username);
  }, [typingMap, selfId]);
}
