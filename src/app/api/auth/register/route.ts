import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { ensureGlobalConversation } from "@/lib/conversations";

const AVATAR_COLORS = [
  "#10b981", "#f97316", "#ec4899", "#8b5cf6",
  "#14b8a6", "#eab308", "#ef4444", "#06b6d4",
  "#84cc16", "#f43f5e",
];

const schema = z.object({
  email: z.string().email().max(120),
  username: z.string().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers and underscores"),
  name: z.string().max(60).optional(),
  password: z.string().min(6).max(100),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const { email, username, name, password } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim();

  const exists = await db.user.findFirst({
    where: {
      OR: [{ email: normalizedEmail }, { username: normalizedUsername }],
    },
  });
  if (exists) {
    if (exists.email === normalizedEmail) {
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }
    return NextResponse.json({ error: "Username already taken" }, { status: 409 });
  }

  const hashed = await bcrypt.hash(password, 10);
  const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  const user = await db.user.create({
    data: {
      email: normalizedEmail,
      username: normalizedUsername,
      name: name?.trim() || null,
      password: hashed,
      avatarColor,
    },
  });

  await ensureGlobalConversation(user.id);

  return NextResponse.json({
    id: user.id,
    email: user.email,
    username: user.username,
    name: user.name,
    avatarColor: user.avatarColor,
  });
}
