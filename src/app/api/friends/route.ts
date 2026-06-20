import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, toSafeUser } from "@/lib/session";
import type { FriendUser } from "@/lib/types";

const USER_SELECT = {
  id: true,
  email: true,
  username: true,
  name: true,
  avatarColor: true,
  bio: true,
} as const;

// GET /api/friends
// Returns { friends, pending (incoming), outgoing } — each item is a FriendUser
// (SafeUser of the other person + friendshipId + direction + status).
export async function GET() {
  const me = await getCurrentUser();
  if (!me) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const friendships = await db.friendship.findMany({
    where: {
      OR: [{ requesterId: me.id }, { receiverId: me.id }],
    },
    include: {
      requester: { select: USER_SELECT },
      receiver: { select: USER_SELECT },
    },
  });

  const friends: FriendUser[] = [];
  const pending: FriendUser[] = [];
  const outgoing: FriendUser[] = [];

  for (const f of friendships) {
    const isRequester = f.requesterId === me.id;
    const peer = isRequester ? f.receiver : f.requester;
    const direction: "outgoing" | "incoming" = isRequester
      ? "outgoing"
      : "incoming";
    const friendUser: FriendUser = {
      ...toSafeUser(peer),
      friendshipId: f.id,
      direction,
      status: f.status as FriendUser["status"],
    };

    if (f.status === "ACCEPTED") {
      friends.push(friendUser);
    } else if (f.status === "PENDING") {
      if (isRequester) outgoing.push(friendUser);
      else pending.push(friendUser);
    }
    // DECLINED friendships are ignored.
  }

  return NextResponse.json({ friends, pending, outgoing });
}
