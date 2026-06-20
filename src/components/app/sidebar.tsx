"use client";

import { useQuery } from "@tanstack/react-query";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  Globe,
  Send,
  Users,
  MessageCircle,
  UserPlus,
  Plus,
  LogOut,
  Sun,
  Moon,
  Settings,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { UserAvatar } from "@/components/app/user-avatar";
import { useAppStore } from "@/lib/store";
import { getConversations, queryKeys } from "@/lib/api";
import type { ConversationSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatPreviewTime } from "@/lib/format";

function ConversationRow({
  conv,
  active,
  onClick,
  renderLabel,
  renderIcon,
  online,
}: {
  conv: ConversationSummary;
  active: boolean;
  onClick: () => void;
  renderLabel: () => string;
  renderIcon: () => React.ReactNode;
  online?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors",
        active
          ? "bg-emerald-500/12 text-foreground"
          : "hover:bg-muted text-foreground/90"
      )}
    >
      {renderIcon()}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "truncate text-sm font-medium",
              active && "text-emerald-600 dark:text-emerald-400"
            )}
          >
            {renderLabel()}
          </span>
          {conv.lastMessage && (
            <span className="shrink-0 text-[10px] text-muted-foreground">
              {formatPreviewTime(conv.lastMessage.createdAt)}
            </span>
          )}
        </div>
        {conv.lastMessage && (
          <p className="truncate text-xs text-muted-foreground">
            <span className="opacity-80">{conv.lastMessage.senderUsername}: </span>
            {conv.lastMessage.content}
          </p>
        )}
      </div>
    </button>
  );
}

export function Sidebar() {
  const { data: session } = useSession();
  const user = session?.user;
  const { resolvedTheme, setTheme } = useTheme();

  const { data: conversations } = useQuery({
    queryKey: queryKeys.conversations,
    queryFn: getConversations,
    refetchInterval: 15000,
  });

  const activeId = useAppStore((s) => s.activeConversationId);
  const setActive = useAppStore((s) => s.setActive);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const setFriendsOpen = useAppStore((s) => s.setFriendsOpen);
  const setCreateGroupOpen = useAppStore((s) => s.setCreateGroupOpen);
  const online = useAppStore((s) => s.online);

  const globalConv = conversations?.find((c) => c.type === "GLOBAL");
  const dms = conversations?.filter((c) => c.type === "DM") ?? [];
  const groups = conversations?.filter((c) => c.type === "GROUP") ?? [];

  function select(conv: ConversationSummary) {
    setActive(conv.id, conv.type);
    setSidebarOpen(false);
  }

  return (
    <div className="flex h-full flex-col bg-sidebar">
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-4 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-md shadow-emerald-500/30">
          <Send className="h-5 w-5 -rotate-12" />
        </div>
        <div className="leading-tight">
          <div className="text-base font-bold tracking-tight">FlyNotes</div>
          <div className="text-[11px] text-muted-foreground">
            {user ? `@${user.username}` : "messaging"}
          </div>
        </div>
      </div>

      <Separator />

      <ScrollArea className="flex-1 px-2 py-2">
        {/* Global */}
        <div className="px-1.5 pb-1 pt-1">
          {globalConv ? (
            <ConversationRow
              conv={globalConv}
              active={activeId === globalConv.id}
              onClick={() => select(globalConv)}
              renderLabel={() => "Global Chat"}
              renderIcon={() => (
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <Globe className="h-5 w-5" />
                </span>
              )}
            />
          ) : (
            <div className="px-2.5 py-2 text-xs text-muted-foreground">
              Loading global…
            </div>
          )}
        </div>

        <Separator className="my-1.5" />

        {/* Direct Messages */}
        <div className="px-2.5 pb-1 pt-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Direct Messages
            </span>
            <button
              onClick={() => setFriendsOpen(true)}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Start a DM from friends"
            >
              <UserPlus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="space-y-0.5">
          {dms.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              No conversations yet. Add a friend to start.
            </p>
          ) : (
            dms.map((conv) => {
              const peer = conv.peer;
              const isOnline = peer ? online[peer.id] : false;
              return (
                <ConversationRow
                  key={conv.id}
                  conv={conv}
                  active={activeId === conv.id}
                  onClick={() => select(conv)}
                  renderLabel={() => peer?.name ?? peer?.username ?? "Unknown"}
                  renderIcon={() =>
                    peer ? (
                      <UserAvatar
                        username={peer.username}
                        name={peer.name}
                        color={peer.avatarColor}
                        size="md"
                        online={isOnline}
                      />
                    ) : (
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted">
                        <MessageCircle className="h-4 w-4" />
                      </span>
                    )
                  }
                />
              );
            })
          )}
        </div>

        <Separator className="my-1.5" />

        {/* Groups */}
        <div className="px-2.5 pb-1 pt-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Groups
            </span>
            <button
              onClick={() => setCreateGroupOpen(true)}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Create a group"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="space-y-0.5">
          {groups.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              No groups yet. Create one to chat with several friends.
            </p>
          ) : (
            groups.map((conv) => (
              <ConversationRow
                key={conv.id}
                conv={conv}
                active={activeId === conv.id}
                onClick={() => select(conv)}
                renderLabel={() => conv.name ?? "Unnamed group"}
                renderIcon={() => (
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300">
                    <Users className="h-5 w-5" />
                  </span>
                )}
              />
            ))
          )}
        </div>
      </ScrollArea>

      <Separator />

      {/* Footer / user card */}
      <div className="flex items-center gap-2 px-3 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {user && (
            <UserAvatar
              username={user.username}
              name={user.name}
              color={user.avatarColor}
              size="md"
              online
            />
          )}
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-medium">
              {user?.name ?? user?.username}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              @{user?.username}
            </div>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          title="Toggle theme"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => setFriendsOpen(true)}
          title="Friends"
        >
          <Settings className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-destructive"
          onClick={() => {
            signOut({ callbackUrl: "/" });
            toast.info("Signed out");
          }}
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
