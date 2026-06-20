"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { UserAvatar } from "@/components/app/user-avatar";
import { useAppStore } from "@/lib/store";
import { getFriends, createGroup, queryKeys } from "@/lib/api";
import type { ConversationSummary } from "@/lib/types";

export function CreateGroupDialog() {
  const open = useAppStore((s) => s.createGroupOpen);
  const setOpen = useAppStore((s) => s.setCreateGroupOpen);
  const setActive = useAppStore((s) => s.setActive);
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const { data: friendsData } = useQuery({
    queryKey: queryKeys.friends,
    queryFn: getFriends,
    enabled: open,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createGroup({
        name: name.trim(),
        description: description.trim() || undefined,
        memberIds: Object.keys(selected).filter((k) => selected[k]),
      }),
    onSuccess: (conv) => {
      // Optimistically insert the new group so the sidebar + active view
      // resolve instantly (avoids a stale-list race right after creation).
      queryClient.setQueryData<ConversationSummary[]>(
        queryKeys.conversations,
        (prev) => (prev ? [conv, ...prev] : [conv])
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.conversations });
      queryClient.invalidateQueries({ queryKey: queryKeys.friends });
      setOpen(false);
      setName("");
      setDescription("");
      setSelected({});
      setActive(conv.id, "GROUP");
      toast.success(`Group “${conv.name}” created`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not create group"),
  });

  function toggle(id: string) {
    setSelected((s) => ({ ...s, [id]: !s[id] }));
  }

  const selectedCount = Object.values(selected).filter(Boolean).length;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setName("");
          setDescription("");
          setSelected({});
        }
      }}
    >
      <DialogContent className="max-h-[85vh] gap-0 p-0 sm:max-w-md">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-violet-500" />
            Create a Group
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 px-5 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="group-name">Group name</Label>
            <Input
              id="group-name"
              placeholder="e.g. Weekend Plans"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="group-desc">Description (optional)</Label>
            <Textarea
              id="group-desc"
              placeholder="What's this group about?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={200}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Add members</Label>
              <span className="text-xs text-muted-foreground">
                {selectedCount} selected
              </span>
            </div>
            <ScrollArea className="h-56 rounded-lg border">
              <div className="space-y-0.5 p-2">
                {friendsData && friendsData.friends.length > 0 ? (
                  friendsData.friends.map((f) => (
                    <label
                      key={f.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg p-2 hover:bg-muted"
                    >
                      <Checkbox
                        checked={!!selected[f.id]}
                        onCheckedChange={() => toggle(f.id)}
                      />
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
                    </label>
                  ))
                ) : (
                  <p className="p-4 text-center text-xs text-muted-foreground">
                    Add friends first to invite them to a group.
                  </p>
                )}
              </div>
            </ScrollArea>
          </div>
        </div>

        <DialogFooter className="border-t px-5 py-4">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            className="gap-1.5 bg-violet-500 text-white hover:bg-violet-600"
            disabled={!name.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            {createMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Users className="h-4 w-4" />
            )}
            Create Group
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
