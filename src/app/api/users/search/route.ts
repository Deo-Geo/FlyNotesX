import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, toSafeUser } from "@/lib/session";

// GET /api/users/search?q=<query>
// Search users by username/name/email (case-insensitive contains), exclude self, limit 15.
// Each result includes friendshipStatus (null | "PENDING" | "ACCEPTED") and direction
// ("outgoing" | "incoming" | null) computed from Friendship rows between me and the user.
export async function GET(req: Request) {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  if (!q) {
    return NextResponse.json([]);
  }

  // SQLite `contains` is case-insensitive by default for ASCII.
  const users = await db.user.findMany({
    where: {
      id: { not: me.id },
      OR: [
        { username: { contains: q } },
        { name: { contains: q } },
        { email: { contains: q } },
      ],
    },
    take: 15,
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      avatarColor: true,
      bio: true,
    },
  });

  const userIds = users.map((u) => u.id);
  const friendships = await db.friendship.findMany({
    where: {
      OR: [
        { requesterId: me.id, receiverId: { in: userIds } },
        { requesterId: { in: userIds }, receiverId: me.id },
      ],
    },
  });

  // Map otherUserId -> { status, direction }
  const fsMap = new Map<
    string,
    { status: string; direction: "outgoing" | "incoming" }
  >();
  for (const f of friendships) {
    const otherId = f.requesterId === me.id ? f.receiverId : f.requesterId;
    const direction: "outgoing" | "incoming" =
      f.requesterId === me.id ? "outgoing" : "incoming";
    fsMap.set(otherId, { status: f.status, direction });
  }

  const result = users.map((u) => {
    const fs = fsMap.get(u.id);
    const friendshipStatus =
      fs?.status === "PENDING" || fs?.status === "ACCEPTED" ? fs.status : null;
    return {
      ...toSafeUser(u),
      friendshipStatus,
      direction: friendshipStatus ? fs!.direction : null,
    };
  });

  return NextResponse.json(result);
}
