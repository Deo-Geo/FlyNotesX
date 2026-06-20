import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import type { SafeUser } from "@/lib/types";

export async function getCurrentUser(): Promise<SafeUser | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as any)?.id;
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      avatarColor: true,
      bio: true,
    },
  });
  return user;
}

export function toSafeUser(u: {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarColor: string;
  bio: string | null;
}): SafeUser {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    name: u.name,
    avatarColor: u.avatarColor,
    bio: u.bio,
  };
}
