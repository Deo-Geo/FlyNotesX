"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Crown,
  UserMinus,
  UserPlus,
  LogOut,
  Trash2,
  Loader2,
  Users,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/app/user-avatar";
import { useAppStore } from "@/lib/store";
import { useSession } from "next-auth/react";
import {
  getGroup,
  getFriends,
  addGroupMember,
  removeGroupMember,
  leaveGroup,
  queryKeys,
} from "@/lib/api";
import { useState } from "react";

export function GroupInfoDialog() {
  const open = useAppStore((s) => s.groupInfoOpen);
  const setOpen = useAppStore((s) => s.setGroupInfoOpen);
  const activeId = useAppStore((s) => s.activeConversationId);
  const setActive = useAppStore((s) => s.setActive);
  const { data: session } = useSession();
  const me = session?.user;
  const queryClient = useQueryClient();
  const [addMode, setAddMode] = useState(false);

  const { data: group, isLoading } = useQuery({
    queryKey: activeId ? queryKeys.group(activeId) : ["group", "none"],
    queryFn: () => getGroup(activeId!),
    enabled: open && !!activeId,
  });

  const { data: friendsData } = useQuery({
    queryKey: queryKeys.friends,
    queryFn: getFriends,
    enabled: open,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.conversations });
    if (activeId) queryClient.invalidateQueries({ queryKey: queryKeys.group(activeId) });
    queryClient.invalidateQueries({ queryKey: queryKeys.friends });
  };

  const addMutation = useMutation({
    mutationFn: (userId: string) => addGroupMember(activeId!, userId),
    onSuccess: () => {
      invalidateAll();
      toast.success("Member added");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not add member"),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeGroupMember(activeId!, userId),
    onSuccess: () => {
      invalidateAll();
      toast.info("Member removed");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not remove member"),
  });

  const leaveMutation = useMutation({
    mutationFn: () => leaveGroup(activeId!),
    onSuccess: () => {
      invalidateAll();
      setOpen(false);
      setActive(null, null);
      toast.info("You left the group");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not leave group"),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/groups/${activeId}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        throw new Error(d?.error ?? "Could not delete group");
      }
      return res.json();
    },
    onSuccess: () => {
      invalidateAll();
      setOpen(false);
      setActive(null, null);
      toast.info("Group deleted");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not delete group"),
  });

  const isOwner = !!me && !!group && group.ownerId === me.id;
  const members = group?.members ?? [];
  const memberIds = new Set(members.map((m) => m.id));
  const addableFriends =
    friendsData?.friends.filter((f) => !memberIds.has(f.id)) ?? [];

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setAddMode(false); }}>
      <DialogContent className="max-h-[85vh] gap-0 p-0 sm:max-w-md">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-violet-500" />
            Group Info
          </DialogTitle>
        </DialogHeader>

        {isLoading || !group ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-4 px-5 py-4">
            <div>
              <h3 className="text-lg font-semibold">{group.name}</h3>
              {group.description ? (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {group.description}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  No description
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {members.length} member{members.length === 1 ? "" : "s"}
              </p>
            </div>

            {/* Add members toggle */}
            {isOwner && (
              <div>
                {!addMode ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setAddMode(true)}
                  >
                    <UserPlus className="h-4 w-4" />
                    Add members
                  </Button>
                ) : (
                  <div className="rounded-lg border p-2">
                    <div className="mb-2 flex items-center justify-between px-1">
                      <span className="text-xs font-medium">
                        Add friends ({addableFriends.length} available)
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        onClick={() => setAddMode(false)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <ScrollArea className="h-40">
                      <div className="space-y-0.5">
                        {addableFriends.length === 0 ? (
                          <p className="p-3 text-center text-xs text-muted-foreground">
                            All your friends are already in this group.
                          </p>
                        ) : (
                          addableFriends.map((f) => (
                            <div
                              key={f.id}
                              className="flex items-center gap-2 rounded-md p-1.5 hover:bg-muted"
                            >
                              <UserAvatar
                                username={f.username}
                                name={f.name}
                                color={f.avatarColor}
                                size="sm"
                              />
                              <span className="min-w-0 flex-1 truncate text-sm">
                                {f.name ?? f.username}
                              </span>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 gap-1 text-emerald-600 dark:text-emerald-400"
                                onClick={() => addMutation.mutate(f.id)}
                                disabled={addMutation.isPending}
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                Add
                              </Button>
                            </div>
                          ))
                        )}
                      </div>
                    </ScrollArea>
                  </div>
                )}
              </div>
            )}

            <div>
              <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Members
              </p>
              <ScrollArea className="h-56 rounded-lg border">
                <div className="space-y-0.5 p-2">
                  {members.map((m) => {
                    const owner = group.ownerId === m.id;
                    const isMe = me?.id === m.id;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted"
                      >
                        <UserAvatar
                          username={m.username}
                          name={m.name}
                          color={m.avatarColor}
                          size="md"
                        />
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium">
                              {m.name ?? m.username}
                              {isMe && (
                                <span className="ml-1 text-xs text-muted-foreground">
                                  (you)
                                </span>
                              )}
                            </span>
                            {owner && (
                              <Badge
                                variant="secondary"
                                className="gap-1 bg-amber-500/15 text-[10px] text-amber-600 dark:text-amber-400"
                              >
                                <Crown className="h-2.5 w-2.5" />
                                Owner
                              </Badge>
                            )}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            @{m.username}
                          </div>
                        </div>
                        {isOwner && !owner && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => removeMutation.mutate(m.id)}
                            disabled={removeMutation.isPending}
                            title="Remove member"
                          >
                            <UserMinus className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>
          </div>
        )}

        <DialogFooter className="border-t px-5 py-4">
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={() => leaveMutation.mutate()}
            disabled={leaveMutation.isPending}
          >
            <LogOut className="h-4 w-4" />
            Leave group
          </Button>
          {isOwner && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="destructive"
                  className="gap-1.5"
                  disabled={deleteMutation.isPending}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this group?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently removes the group and all its messages.
                    This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => deleteMutation.mutate()}
                  >
                    Delete group
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
