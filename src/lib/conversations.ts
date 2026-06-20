import { db } from "@/lib/db";

// Ensure the single GLOBAL conversation exists and a user is a member of it.
// Called after registration so every user is in the global chat.
export async function ensureGlobalConversation(userId: string) {
  let global = await db.conversation.findFirst({ where: { type: "GLOBAL" } });
  if (!global) {
    global = await db.conversation.create({
      data: { type: "GLOBAL", name: "Global" },
    });
  }
  const existing = await db.conversationMember.findUnique({
    where: {
      conversationId_userId: { conversationId: global.id, userId },
    },
  });
  if (!existing) {
    await db.conversationMember.create({
      data: { conversationId: global.id, userId, role: "MEMBER" },
    });
  }
  return global;
}

export async function getGlobalConversationId() {
  let global = await db.conversation.findFirst({ where: { type: "GLOBAL" } });
  if (!global) {
    global = await db.conversation.create({
      data: { type: "GLOBAL", name: "Global" },
    });
  }
  return global.id;
}
