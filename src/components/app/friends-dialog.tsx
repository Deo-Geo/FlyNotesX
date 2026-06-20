"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  MessageCircle,
  UserMinus,
  Check,
  X,
  Search,
  Loader2,
  UserPlus,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { UserAvatar } from "@/components/app/user-avatar";
import { useAppStore } from "@/lib/store";
import {
  getFriends,
  searchUsers,
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  removeFriend,
  getOrCreateDM,
  queryKeys,
  type UserSearchResult,
} from "@/lib/api";
import type { ConversationSummary, FriendUser } from "@/lib/types";

function EmptyHint({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

export function FriendsDialog() {
  const open = useAppStore((s) => s.friendsOpen);
  const setOpen = useAppStore((s) => s.setFriendsOpen);
  const setActive = useAppStore((s) => s.setActive);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"friends" | "requests" | "add">("friends");
  const [search, setSearch] = useState("");

  const { data: friendsData, isLoading } = useQuery({
    queryKey: queryKeys.friends,
    queryFn: getFriends,
    enabled: open,
  });

  const { data: results, isFetching: searching } = useQuery({
    queryKey: queryKeys.userSearch(search),
    queryFn: () => searchUsers(search),
    enabled: open && tab === "add" && search.trim().length >= 1,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.friends });
    queryClient.invalidateQueries({ queryKey: queryKeys.conversations });
  };

  const startDMMutation = useMutation({
    mutationFn: (friend: FriendUser) => getOrCreateDM(friend.id),
    onSuccess: (data, friend) => {
      // Optimistically insert a DM summary so the chat opens instantly
      // (avoids a stale-list race / EmptyState flash for brand-new DMs).
      const summary: ConversationSummary = {
        id: data.conversationId,
        type: "DM",
        name: null,
        description: null,
        ownerId: null,
        peer: {
          id: friend.id,
          email: friend.email,
          username: friend.username,
          name: friend.name,
          avatarColor: friend.avatarColor,
          bio: friend.bio,
        },
        lastMessage: null,
        createdAt: new Date().toISOString(),
      };
      queryClient.setQueryData<ConversationSummary[]>(
        queryKeys.conversations,
        (prev) => (prev ? [summary, ...prev.filter((c) => c.id !== summary.id)] : [summary])
      );
      invalidateAll();
      setOpen(false);
      setActive(data.conversationId, "DM");
      toast.success("Opened conversation");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not open conversation"),
  });

  const sendMutation = useMutation({
    mutationFn: (userId: string) => sendFriendRequest(userId),
    onSuccess: () => {
      invalidateAll();
      toast.success("Friend request sent");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not send request"),
  });

  const acceptMutation = useMutation({
    mutationFn: (friendshipId: string) => acceptFriendRequest(friendshipId),
    onSuccess: () => {
      invalidateAll();
      toast.success("You are now friends");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not accept"),
  });

  const rejectMutation = useMutation({
    mutationFn: (friendshipId: string) => rejectFriendRequest(friendshipId),
    onSuccess: () => {
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not reject"),
  });

  const removeMutation = useMutation({
    mutationFn: (friendshipId: string) => removeFriend(friendshipId),
    onSuccess: () => {
      invalidateAll();
      toast.info("Removed friend");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not remove"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85vh] gap-0 p-0 sm:max-w-md">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-emerald-500" />
            Friends
          </DialogTitle>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as any)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList className="m-3 grid grid-cols-3">
            <TabsTrigger value="friends">
              Friends
              {friendsData && friendsData.friends.length > 0 && (
                <span className="ml-1 rounded-full bg-emerald-500/15 px-1.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                  {friendsData.friends.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="requests">
              Requests
              {friendsData && friendsData.pending.length > 0 && (
                <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 text-[10px] text-amber-600 dark:text-amber-400">
                  {friendsData.pending.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="add">Add</TabsTrigger>
          </TabsList>

          <TabsContent value="friends" className="m-0 min-h-0 flex-1 overflow-hidden">
            <ScrollArea className="h-[55vh]">
              <div className="space-y-1 px-3 pb-4">
                {isLoading ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : friendsData && friendsData.friends.length > 0 ? (
                  friendsData.friends.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted"
                    >
                      <UserAvatar
                        username={f.username}
                        name={f.name}
                        color={f.avatarColor}
                        size="md"
                      />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate text-sm font-medium">
                          {f.name ?? f.username}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          @{f.username}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5"
                        onClick={() => startDMMutation.mutate(f)}
                        disabled={startDMMutation.isPending}
                      >
                        <MessageCircle className="h-4 w-4" />
                        Message
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => removeMutation.mutate(f.friendshipId)}
                        disabled={removeMutation.isPending}
                        title="Remove friend"
                      >
                        <UserMinus className="h-4 w-4" />
                      </Button>
                    </div>
                  ))
                ) : (
                  <EmptyHint>
                    No friends yet. Switch to the <strong>Add</strong> tab to
                    find people.
                  </EmptyHint>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="requests" className="m-0 min-h-0 flex-1 overflow-hidden">
            <ScrollArea className="h-[55vh]">
              <div className="space-y-1 px-3 pb-4">
                {isLoading ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : friendsData && friendsData.pending.length > 0 ? (
                  <>
                    <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Incoming
                    </p>
                    {friendsData.pending.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted"
                      >
                        <UserAvatar
                          username={f.username}
                          name={f.name}
                          color={f.avatarColor}
                          size="md"
                        />
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="truncate text-sm font-medium">
                            {f.name ?? f.username}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            @{f.username}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          className="h-8 gap-1.5 bg-emerald-500 text-white hover:bg-emerald-600"
                          onClick={() =>
                            acceptMutation.mutate(f.friendshipId)
                          }
                          disabled={acceptMutation.isPending}
                        >
                          <Check className="h-4 w-4" />
                          Accept
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            rejectMutation.mutate(f.friendshipId)
                          }
                          disabled={rejectMutation.isPending}
                          title="Reject"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </>
                ) : (
                  <EmptyHint>No pending friend requests.</EmptyHint>
                )}

                {friendsData && friendsData.outgoing.length > 0 && (
                  <>
                    <p className="px-2 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Outgoing
                    </p>
                    {friendsData.outgoing.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center gap-3 rounded-lg p-2 opacity-80"
                      >
                        <UserAvatar
                          username={f.username}
                          name={f.name}
                          color={f.avatarColor}
                          size="md"
                        />
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="truncate text-sm font-medium">
                            {f.name ?? f.username}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            @{f.username}
                          </div>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Requested
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent value="add" className="m-0 min-h-0 flex-1 overflow-hidden">
            <div className="px-3 pb-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  placeholder="Search by username or email…"
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <ScrollArea className="h-[48vh]">
              <div className="space-y-1 px-3 pb-4">
                {search.trim().length === 0 ? (
                  <EmptyHint>
                    Start typing to find people on FlyNotes.
                  </EmptyHint>
                ) : searching ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : results && results.length > 0 ? (
                  results.map((u: UserSearchResult) => (
                    <SearchResultRow
                      key={u.id}
                      user={u}
                      onAdd={() => sendMutation.mutate(u.id)}
                      adding={sendMutation.isPending}
                    />
                  ))
                ) : (
                  <EmptyHint>No users found.</EmptyHint>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function SearchResultRow({
  user,
  onAdd,
  adding,
}: {
  user: UserSearchResult;
  onAdd: () => void;
  adding: boolean;
}) {
  const isFriend = user.friendshipStatus === "ACCEPTED";
  const isRequested =
    user.friendshipStatus === "PENDING" && user.direction === "outgoing";
  const isIncoming =
    user.friendshipStatus === "PENDING" && user.direction === "incoming";

  return (
    <div className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted">
      <UserAvatar
        username={user.username}
        name={user.name}
        color={user.avatarColor}
        size="md"
      />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-sm font-medium">
          {user.name ?? user.username}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          @{user.username}
        </div>
      </div>
      {isFriend ? (
        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
          Friend
        </span>
      ) : isRequested ? (
        <span className="text-xs text-muted-foreground">Requested</span>
      ) : isIncoming ? (
        <span className="text-xs text-amber-600 dark:text-amber-400">
          Check Requests
        </span>
      ) : (
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
          onClick={onAdd}
          disabled={adding}
        >
          <UserPlus className="h-4 w-4" />
          Add
        </Button>
      )}
    </div>
  );
}
