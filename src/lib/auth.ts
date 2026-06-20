import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { ensureGlobalConversation } from "@/lib/conversations";

const AVATAR_COLORS = [
  "#10b981", "#f97316", "#ec4899", "#8b5cf6",
  "#14b8a6", "#eab308", "#ef4444", "#06b6d4",
  "#84cc16", "#f43f5e",
];

function pickAvatarColor(): string {
  return AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
}

// Build a valid username ([a-zA-Z0-9_], min 3) from an email prefix or name.
function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .replace(/^[0-9]+/, "")
    .slice(0, 20);
  if (cleaned.length < 3) return (cleaned + "user").slice(0, 20);
  return cleaned || "user";
}

// Append a numeric suffix until the username is unique.
async function ensureUniqueUsername(base: string): Promise<string> {
  let candidate = base;
  if (candidate.length < 3) candidate = (candidate + "user").slice(0, 20);
  let suffix = 0;
  while (await db.user.findUnique({ where: { username: candidate } })) {
    suffix += 1;
    candidate = `${base.slice(0, 20 - String(suffix).length)}${suffix}`;
  }
  return candidate;
}

// Build the providers list. Google is only registered when credentials are
// present so the app keeps working (credentials login) without them.
const providers: NextAuthOptions["providers"] = [
  CredentialsProvider({
    name: "Credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      if (!credentials?.email || !credentials?.password) return null;
      const email = credentials.email.trim().toLowerCase();
      const user = await db.user.findUnique({ where: { email } });
      if (!user) return null;
      const valid = await bcrypt.compare(credentials.password, user.password);
      if (!valid) return null;
      return {
        id: user.id,
        email: user.email,
        name: user.name ?? user.username,
        username: user.username,
        avatarColor: user.avatarColor,
      } as any;
    },
  }),
];

export const googleEnabled = !!(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
);

if (googleEnabled) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      // Allow a Google account whose email matches an existing FlyNotes
      // account (e.g. created via email/password) to sign in to that account.
      allowDangerousEmailAccountLinking: true,
    })
  );
}

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/",
  },
  providers,
  callbacks: {
    // Provision / link Google users on first sign-in.
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        const email = user.email?.trim().toLowerCase();
        if (!email) return false;

        let dbUser = await db.user.findUnique({ where: { email } });
        if (!dbUser) {
          // First Google sign-in: create the account with an auto-generated
          // username (derived from the email prefix / name) and a random
          // password (Google users never use password login).
          const base = sanitizeUsername(
            user.email?.split("@")[0] ?? user.name ?? "user"
          );
          const username = await ensureUniqueUsername(base);
          dbUser = await db.user.create({
            data: {
              email,
              username,
              name: user.name ?? null,
              password: await bcrypt.hash(randomBytes(32).toString("hex"), 10),
              avatarColor: pickAvatarColor(),
            },
          });
          await ensureGlobalConversation(dbUser.id);
        }

        // Carry our DB fields into the jwt callback (NextAuth's default `user`
        // for Google only has id/name/email/image — id is the Google sub, not
        // our DB id, so we must overwrite it here).
        (user as any).id = dbUser.id;
        (user as any).username = dbUser.username;
        (user as any).avatarColor = dbUser.avatarColor;
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        const u = user as any;
        token.id = u.id;
        token.username = u.username;
        token.avatarColor = u.avatarColor ?? "#10b981";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).username = token.username;
        (session.user as any).avatarColor = token.avatarColor;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET ?? "flynotes-dev-secret-change-me",
};
