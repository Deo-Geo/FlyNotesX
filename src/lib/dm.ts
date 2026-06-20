import type { PrismaClient, Prisma } from "@prisma/client";

// A client that works both as the root PrismaClient and as a transaction client.
type TxClient = PrismaClient | Prisma.TransactionClient;

/**
 * Find an existing DM conversation between two users.
 * A DM is a Conversation of type "DM" with exactly 2 members, both users.
 */
export async function findExistingDM(
  tx: TxClient,
  userIdA: string,
  userIdB: string
) {
  const candidates = await tx.conversation.findMany({
    where: {
      type: "DM",
      members: { some: { userId: userIdA } },
    },
    include: { members: true },
  });
  return (
    candidates.find(
      (c) =>
        c.members.length === 2 &&
        c.members.some((m) => m.userId === userIdB)
    ) ?? null
  );
}

/**
 * Find an existing DM conversation between two users, or create a new one.
 * Returns the conversation (without members included — caller can refetch if needed).
 */
export async function findOrCreateDM(
  tx: TxClient,
  userIdA: string,
  userIdB: string
) {
  const existing = await findExistingDM(tx, userIdA, userIdB);
  if (existing) return existing;

  const conv = await tx.conversation.create({
    data: {
      type: "DM",
      members: {
        create: [
          { userId: userIdA, role: "MEMBER" },
          { userId: userIdB, role: "MEMBER" },
        ],
      },
    },
    include: { members: true },
  });
  return conv;
}
