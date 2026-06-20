"use client";

import { Check } from "lucide-react";
import { UserAvatar } from "@/components/app/user-avatar";
import { formatMessageTime } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

interface MessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  showHeader: boolean;
  pending?: boolean;
  isGroup?: boolean;
}

export function MessageBubble({
  message,
  isOwn,
  showHeader,
  pending,
  isGroup,
}: MessageBubbleProps) {
  return (
    <div
      className={cn(
        "flex w-full gap-2.5 px-1",
        isOwn ? "flex-row-reverse" : "flex-row",
        showHeader ? "mt-3" : "mt-0.5"
      )}
    >
      {/* Avatar gutter (only for non-own, and only on header rows) */}
      {!isOwn && (
        <div className="w-9 shrink-0">
          {showHeader && (
            <UserAvatar
              username={message.senderUsername}
              name={message.senderName}
              color={message.senderAvatarColor}
              size="md"
            />
          )}
        </div>
      )}

      <div
        className={cn(
          "flex max-w-[78%] flex-col sm:max-w-[70%]",
          isOwn ? "items-end" : "items-start"
        )}
      >
        {showHeader && (
          <div
            className={cn(
              "mb-1 flex items-baseline gap-2 px-1",
              isOwn ? "flex-row-reverse" : "flex-row"
            )}
          >
            <span className="text-xs font-semibold">
              {isOwn ? "You" : message.senderName ?? `@${message.senderUsername}`}
            </span>
            {isGroup && !isOwn && (
              <span className="text-[10px] text-muted-foreground">
                @{message.senderUsername}
              </span>
            )}
            <span className="text-[10px] text-muted-foreground">
              {formatMessageTime(message.createdAt)}
            </span>
          </div>
        )}
        <div
          className={cn(
            "whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-sm",
            isOwn
              ? "bg-emerald-500 text-white rounded-br-md"
              : "bg-muted text-foreground rounded-bl-md",
            pending && "opacity-60"
          )}
        >
          {message.content}
          {pending && (
            <Check className="ml-1 inline h-3 w-3 opacity-70" aria-label="sending" />
          )}
        </div>
      </div>
    </div>
  );
}
