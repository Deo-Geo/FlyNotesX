import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

// POST /api/groups/[id]/leave
// Member leaves (same as removing self). If owner leaves, promote oldest remaining
// member to OWNER; if no members remain, delete the group. Return { ok: true }.
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { error: "Group id is required" },
      { status: 400 }
    );
  }

  const group = await db.conversation.findUnique({
    where: { id },
    include: {
      members: {
        orderBy: { joinedAt: "asc" },
        select: { id: true, userId: true, role: true, joinedAt: true },
      },
    },
  });
  if (!group || group.type !== "GROUP") {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  const target = group.members.find((m) => m.userId === me.id);
  if (!target) {
    return NextResponse.json(
      { error: "You are not a member of this group" },
      { status: 403 }
    );
  }

  await db.$transaction(async (tx) => {
    await tx.conversationMember.delete({ where: { id: target.id } });

    if (target.role === "OWNER") {
      const remaining = group.members.filter((m) => m.userId !== me.id);
      if (remaining.length > 0) {
        const oldest = remaining[0]; // ordered by joinedAt asc
        await tx.conversationMember.update({
          where: { id: oldest.id },
          data: { role: "OWNER" },
        });
        await tx.conversation.update({
          where: { id },
          data: { ownerId: oldest.userId },
        });
      } else {
        // No members remain — delete the group (cascade handles messages + memberships).
        await tx.conversation.delete({ where: { id } });
      }
    }
  });

  return NextResponse.json({ ok: true });
}
