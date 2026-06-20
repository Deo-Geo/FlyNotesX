"use client";

import { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import {
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { Globe, Users, MessageCircle, Info, Send, Loader2, ChevronDown, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/app/user-avatar";
import { MessageBubble } from "@/components/app/message-bubble";
import { useAppStore, useTypingUsers } from "@/lib/store";
import { getMessages, queryKeys } from "@/lib/api";
import { sendSocketMessage } from "@/hooks/use-chat-socket";
import { getSocket } from "@/lib/socket";
import { daySeparatorFor } from "@/lib/format";
import type { ChatMessage, ConversationSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;
const FIVE_MIN = 5 * 60 * 1000;

interface DisplayItem {
  kind: "day";
  key: string;
  label: string;
}

interface DisplayMessage {
  kind: "message";
  key: string;
  message: ChatMessage;
  showHeader: boolean;
  pending?: boolean;
}

type DisplayRow = DisplayItem | DisplayMessage;

export function ChatView({
  conversation,
}: {
  conversation: ConversationSummary;
}) {
  const { data: session } = useSession();
  const me = session?.user;
  const cid = conversation.id;
  const queryClient = useQueryClient();

  const setActive = useAppStore((s) => s.setActive);
  const setGroupInfoOpen = useAppStore((s) => s.setGroupInfoOpen);
  const online = useAppStore((s) => s.online);
  const typingUsers = useTypingUsers(cid, me?.id);

  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const topSentinelRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevPageCountRef = useRef(0);
  const prevScrollHeightRef = useRef(0);
  const stickToBottomRef = useRef(true);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitRef = useRef(0);

  // Join room on select (covers newly created conversations)
  useEffect(() => {
    if (!me) return;
    const socket = getSocket({
      userId: me.id,
      username: me.username,
      avatarColor: me.avatarColor,
    });
    socket.emit("join-room", { conversationId: cid });
    socket.emit("request-online-users", { conversationId: cid });
  }, [cid, me]);

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    status,
  } = useInfiniteQuery({
    queryKey: queryKeys.messages(cid),
    queryFn: ({ pageParam }) =>
      getMessages(cid, pageParam as string | undefined, PAGE_SIZE),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.length === PAGE_SIZE
        ? lastPage[lastPage.length - 1].createdAt
        : undefined,
    enabled: !!cid,
  });

  // Flatten pages (each newest-first) and reverse to oldest-first.
  const messages: ChatMessage[] = useMemo(() => {
    if (!data?.pages) return [];
    const all = data.pages.flat();
    return [...all].reverse();
  }, [data]);

  // Build display rows with day separators + grouping.
  const rows: DisplayRow[] = useMemo(() => {
    const out: DisplayRow[] = [];
    let prev: ChatMessage | null = null;
    for (const m of messages) {
      const sep = daySeparatorFor(prev?.createdAt ?? null, m.createdAt);
      if (sep) {
        out.push({ kind: "day", key: `day-${m.id}`, label: sep });
      }
      const showHeader =
        !prev ||
        prev.senderId !== m.senderId ||
        new Date(m.createdAt).getTime() -
          new Date(prev.createdAt).getTime() >
          FIVE_MIN ||
        !!sep;
      out.push({
        kind: "message",
        key: m.id,
        message: m,
        showHeader,
        pending: m.id.startsWith("temp-"),
      });
      prev = m;
    }
    return out;
  }, [messages]);

  // Track whether user is near the bottom (for auto-scroll on new messages)
  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distFromBottom < 120;
    stickToBottomRef.current = nearBottom;
    setShowScrollBtn(!nearBottom);
  }

  // Auto-scroll to bottom on first load and when new messages arrive (if sticking)
  useLayoutEffect(() => {
    if (status !== "success") return;
    // If pages count didn't grow (i.e., new bottom message, not older load)
    const pageCount = data?.pages.length ?? 0;
    const grewPages = pageCount > prevPageCountRef.current;
    prevPageCountRef.current = pageCount;

    if (grewPages && prevScrollHeightRef.current > 0) {
      // Older messages loaded — preserve scroll position
      const el = scrollRef.current;
      if (el) {
        const newHeight = el.scrollHeight;
        el.scrollTop = newHeight - prevScrollHeightRef.current;
        prevScrollHeightRef.current = 0;
      }
      return;
    }
    if (stickToBottomRef.current) {
      bottomRef.current?.scrollIntoView({ block: "end" });
    }
  }, [rows, status, data?.pages.length]);

  // IntersectionObserver to load older messages when scrolled to top
  useEffect(() => {
    const sentinel = topSentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            entry.isIntersecting &&
            hasNextPage &&
            !isFetchingNextPage
          ) {
            const el = scrollRef.current;
            if (el) prevScrollHeightRef.current = el.scrollHeight;
            fetchNextPage();
          }
        }
      },
      { root, threshold: 0.1 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [input]);

  function emitTyping(isTyping: boolean) {
    if (!me) return;
    const socket = getSocket({
      userId: me.id,
      username: me.username,
      avatarColor: me.avatarColor,
    });
    socket.emit("typing", { conversationId: cid, isTyping });
  }

  function handleInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value);
    const now = Date.now();
    if (now - lastTypingEmitRef.current > 1500) {
      emitTyping(true);
      lastTypingEmitRef.current = now;
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      emitTyping(false);
      lastTypingEmitRef.current = 0;
    }, 2500);
  }

  function sendMessage() {
    if (!me) return;
    const content = input.trim();
    if (!content) return;
    const tempId = sendSocketMessage(
      {
        id: me.id,
        username: me.username,
        avatarColor: me.avatarColor,
        name: me.name ?? null,
      },
      cid,
      content
    );
    // Optimistically prepend a temp message to the newest page of the
    // infinite messages query (each page is newest-first; pages[0] is newest).
    const tempMsg: ChatMessage = {
      id: tempId,
      conversationId: cid,
      senderId: me.id,
      senderUsername: me.username,
      senderAvatarColor: me.avatarColor,
      senderName: me.name ?? null,
      content,
      createdAt: new Date().toISOString(),
    };
    queryClient.setQueryData(queryKeys.messages(cid), (old: any) => {
      if (!old || !Array.isArray(old.pages) || old.pages.length === 0) {
        return { pages: [[tempMsg]], pageParams: [undefined] };
      }
      const pages = old.pages.map((p: ChatMessage[]) => [...p]);
      pages[0] = [tempMsg, ...pages[0]];
      return { ...old, pages };
    });
    // Bump conversations list preview
    queryClient.setQueryData<ConversationSummary[]>(
      queryKeys.conversations,
      (prev) => {
        if (!prev) return prev;
        const idx = prev.findIndex((c) => c.id === cid);
        if (idx < 0) return prev;
        const updated: ConversationSummary = {
          ...prev[idx],
          lastMessage: {
            content,
            createdAt: tempMsg.createdAt,
            senderUsername: me.username,
          },
        };
        return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
      }
    );
    setInput("");
    emitTyping(false);
    stickToBottomRef.current = true;
    setShowScrollBtn(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  // Header info
  const isGroup = conversation.type === "GROUP";
  const isGlobal = conversation.type === "GLOBAL";
  const isDM = conversation.type === "DM";
  const peer = conversation.peer;
  const headerName = isGlobal
    ? "Global Chat"
    : isGroup
    ? conversation.name ?? "Group"
    : peer?.name ?? peer?.username ?? "Direct Message";
  const headerSub = isGlobal
    ? "Everyone on FlyNotes"
    : isGroup
    ? `${conversation.memberCount ?? 0} members`
    : peer
    ? `@${peer.username}`
    : "";
  const peerOnline = peer ? online[peer.id] : false;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background">
      {/* Header */}
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 shrink-0 lg:hidden"
          onClick={() => useAppStore.getState().setSidebarOpen(true)}
          title="Open menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {isGlobal ? (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Globe className="h-5 w-5" />
            </span>
          ) : isGroup ? (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300">
              <Users className="h-5 w-5" />
            </span>
          ) : peer ? (
            <UserAvatar
              username={peer.username}
              name={peer.name}
              color={peer.avatarColor}
              size="lg"
              online={peerOnline}
            />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
              <MessageCircle className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-semibold sm:text-base">
                {headerName}
              </h2>
              {isGlobal && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                  GLOBAL
                </span>
              )}
              {isGroup && (
                <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-600 dark:text-violet-300">
                  GROUP
                </span>
              )}
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {isDM && peer
                ? peerOnline
                  ? "Online"
                  : `@${peer.username}`
                : headerSub}
            </p>
          </div>
        </div>
        {isGroup && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => setGroupInfoOpen(true)}
          >
            <Info className="h-4 w-4" />
            <span className="hidden sm:inline">Info</span>
          </Button>
        )}
      </header>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="fn-scroll min-h-0 flex-1 overflow-y-auto px-2 sm:px-4"
      >
        <div className="mx-auto flex max-w-3xl flex-col py-3">
          <div ref={topSentinelRef} className="h-1" />
          {isFetchingNextPage && (
            <div className="flex items-center justify-center gap-2 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading older
              messages…
            </div>
          )}
          {!hasNextPage && messages.length > 0 && (
            <div className="py-3 text-center text-[11px] text-muted-foreground">
              This is the start of the conversation.
            </div>
          )}
          {status === "pending" && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading messages…
            </div>
          )}
          {status === "error" && (
            <div className="py-10 text-center text-sm text-destructive">
              Failed to load messages.
            </div>
          )}
          {status === "success" && messages.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Send className="h-5 w-5 -rotate-12" />
              </span>
              <p className="text-sm font-medium">No messages yet</p>
              <p className="text-xs text-muted-foreground">
                Say hello to start the conversation.
              </p>
            </div>
          )}

          {rows.map((row) =>
            row.kind === "day" ? (
              <div
                key={row.key}
                className="my-3 flex items-center gap-3 px-1"
              >
                <div className="h-px flex-1 bg-border" />
                <span className="text-[11px] font-medium text-muted-foreground">
                  {row.label}
                </span>
                <div className="h-px flex-1 bg-border" />
              </div>
            ) : (
              <MessageBubble
                key={row.key}
                message={row.message}
                isOwn={row.message.senderId === me?.id}
                showHeader={row.showHeader}
                pending={row.pending}
                isGroup={isGroup}
              />
            )
          )}

          {/* Typing indicator */}
          {typingUsers.length > 0 && (
            <div className="mt-2 flex items-center gap-2 px-1 text-xs text-muted-foreground">
              <span className="flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.3s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.15s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500" />
              </span>
              <span>
                {typingUsers.length === 1
                  ? `${typingUsers[0]} is typing…`
                  : `${typingUsers.slice(0, 2).join(", ")} ${
                      typingUsers.length > 2
                        ? `and ${typingUsers.length - 2} more`
                        : ""
                    } are typing…`}
              </span>
            </div>
          )}

          <div ref={bottomRef} className="h-1" />
        </div>
      </div>

      {/* Scroll-to-bottom button */}
      {showScrollBtn && messages.length > 0 && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            size="icon"
            className="h-8 w-8 -translate-y-2 rounded-full shadow-md"
            onClick={() => {
              stickToBottomRef.current = true;
              setShowScrollBtn(false);
              bottomRef.current?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Input */}
      <div className="border-t bg-background px-3 py-3 sm:px-4">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${
              isGlobal ? "Global" : headerName
            }…`}
            rows={1}
            className="min-h-[44px] max-h-40 resize-none rounded-2xl bg-muted/50 py-3 text-sm"
          />
          <Button
            onClick={sendMessage}
            disabled={!input.trim()}
            size="icon"
            className="h-11 w-11 shrink-0 rounded-full bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-40"
          >
            <Send className="h-4 w-4 -rotate-12" />
          </Button>
        </div>
      </div>
    </div>
  );
}
