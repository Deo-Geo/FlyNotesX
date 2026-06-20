"use client";

import { cn } from "@/lib/utils";

interface UserAvatarProps {
  username: string;
  name?: string | null;
  color?: string;
  size?: "sm" | "md" | "lg" | "xl";
  online?: boolean;
  className?: string;
}

const sizeMap = {
  sm: "h-7 w-7 text-xs",
  md: "h-9 w-9 text-sm",
  lg: "h-11 w-11 text-base",
  xl: "h-16 w-16 text-xl",
};

const dotMap = {
  sm: "h-2 w-2 ring-2",
  md: "h-2.5 w-2.5 ring-2",
  lg: "h-3 w-3 ring-2",
  xl: "h-4 w-4 ring-[3px]",
};

export function UserAvatar({
  username,
  name,
  color = "#10b981",
  size = "md",
  online,
  className,
}: UserAvatarProps) {
  const label = (name?.[0] ?? username[0] ?? "?").toUpperCase();
  return (
    <div className={cn("relative shrink-0", className)}>
      <div
        className={cn(
          "flex items-center justify-center rounded-full font-semibold text-white select-none",
          sizeMap[size]
        )}
        style={{ backgroundColor: color }}
        title={name ? `${name} (@${username})` : `@${username}`}
      >
        {label}
      </div>
      {online !== undefined && (
        <span
          className={cn(
            "absolute -bottom-0 -right-0 rounded-full ring-background",
            dotMap[size],
            online ? "bg-emerald-500" : "bg-zinc-400"
          )}
        />
      )}
    </div>
  );
}
