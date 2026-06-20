import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { ensureGlobalConversation } from "@/lib/conversations";

// GET /api/conversations/global
// Ensures the global conversation exists (and that the caller is a member), then
// returns { id }.
export async function GET() {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const global = await ensureGlobalConversation(me.id);
  return NextResponse.json({ id: global.id });
}
