"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { Menu, Send, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Sidebar } from "@/components/app/sidebar";
import { ChatView } from "@/components/app/chat-view";
import { FriendsDialog } from "@/components/app/friends-dialog";
import { CreateGroupDialog } from "@/components/app/create-group-dialog";
import { GroupInfoDialog } from "@/components/app/group-info-dialog";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { useAppStore } from "@/lib/store";
import { getConversations, queryKeys } from "@/lib/api";

export function ChatApp() {
  const { data: session } = useSession();
  const user = session?.user;
  useChatSocket({ user });

  const { data: conversations } = useQuery({
    queryKey: queryKeys.conversations,
    queryFn: getConversations,
    refetchInterval: 20000,
  });

  const activeId = useAppStore((s) => s.activeConversationId);
  const activeType = useAppStore((s) => s.activeConversationType);
  const setActive = useAppStore((s) => s.setActive);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);

  const activeConversation = conversations?.find((c) => c.id === activeId);

  // Auto-select the Global chat when nothing is selected yet
  useEffect(() => {
    if (!activeId && conversations && conversations.length > 0) {
      const global = conversations.find((c) => c.type === "GLOBAL");
      if (global) setActive(global.id, "GLOBAL");
    }
  }, [activeId, conversations, setActive]);

  // If the active conversation was REMOVED (left group / removed friend), fall
  // back to global. We only reset when the active id was previously known and
  // has now disappeared — NOT for brand-new conversations that haven't been
  // fetched into the list yet (avoids a race right after create/DM start).
  const knownIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!conversations) return;
    const currentIds = new Set(conversations.map((c) => c.id));
    if (activeId && !currentIds.has(activeId)) {
      if (knownIdsRef.current.has(activeId)) {
        const global = conversations.find((c) => c.type === "GLOBAL");
        if (global) setActive(global.id, "GLOBAL");
        else setActive(null, null);
      }
    }
    knownIdsRef.current = currentIds;
  }, [conversations, activeId, setActive]);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-72 shrink-0 border-r lg:block">
        <Sidebar />
      </aside>

      {/* Mobile sidebar sheet */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="w-80 max-w-[85vw] p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
          </SheetHeader>
          <Sidebar />
        </SheetContent>
      </Sheet>

      {/* Main area */}
      <main className="flex min-w-0 flex-1 flex-col">
        {activeConversation ? (
          <ChatView conversation={activeConversation} />
        ) : (
          <EmptyState onOpenSidebar={() => setSidebarOpen(true)} />
        )}
      </main>

      {/* Dialogs */}
      <FriendsDialog />
      <CreateGroupDialog />
      <GroupInfoDialog />
    </div>
  );
}

function EmptyState({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
        <Send className="h-8 w-8 -rotate-12" />
      </div>
      <div>
        <h2 className="text-xl font-bold">Welcome to FlyNotes</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Select a conversation from the sidebar, or jump into the Global chat.
        </p>
      </div>
      <Button
        variant="outline"
        className="gap-2 lg:hidden"
        onClick={onOpenSidebar}
      >
        <Menu className="h-4 w-4" />
        Open menu
      </Button>
      <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <MessageCircle className="h-3.5 w-3.5" />
        Real-time messaging with friends & groups
      </div>
    </div>
  );
}
