import { format, isToday, isYesterday, isSameDay } from "date-fns";

export function formatPreviewTime(iso: string): string {
  const d = new Date(iso);
  if (isToday(d)) return format(d, "HH:mm");
  if (isYesterday(d)) return "Yesterday";
  return format(d, "dd/MM");
}

export function formatMessageTime(iso: string): string {
  return format(new Date(iso), "HH:mm");
}

export function formatDaySeparator(iso: string): string {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "EEEE, d MMMM yyyy");
}

export function sameDay(aIso: string, bIso: string): boolean {
  return isSameDay(new Date(aIso), new Date(bIso));
}

export interface DayGroup {
  day: string; // formatted label
  dateIso: string;
  messages: { iso: string; first: boolean }[];
}

// Groups message ISO timestamps into consecutive runs by day (for separators).
export function daySeparatorFor(
  prevIso: string | null,
  curIso: string
): string | null {
  if (!prevIso) return formatDaySeparator(curIso);
  if (!sameDay(prevIso, curIso)) return formatDaySeparator(curIso);
  return null;
}
