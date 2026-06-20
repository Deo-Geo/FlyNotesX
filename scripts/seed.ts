// Seed script: creates a few demo users + global chat chatter.
// Run with: bun run scripts/seed.ts
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const DEMO_PASSWORD = "password123";

const DEMO_USERS = [
  { username: "skyler", name: "Skyler Quinn", email: "skyler@flynotes.app", avatarColor: "#10b981", bio: "Coffee, code, and clouds ☁️" },
  { username: "nova", name: "Nova Reyes", email: "nova@flynotes.app", avatarColor: "#f97316", bio: "Stargazer. Night owl." },
  { username: "pixel", name: "Pixel", email: "pixel@flynotes.app", avatarColor: "#ec4899", bio: "Pixel pusher & meme connoisseur" },
  { username: "ember", name: "Ember Lee", email: "ember@flynotes.app", avatarColor: "#8b5cf6", bio: "Designing things that fly" },
];

const GLOBAL_MESSAGES = [
  { sender: "skyler", content: "Morning everyone! ☀️ Anyone shipping something cool today?" },
  { sender: "nova", content: "Just pushed a new feature at 2am, living on the edge 😅" },
  { sender: "pixel", content: "living dangerously is the only way to ship lol" },
  { sender: "ember", content: "Is the global chat the new town square? I think yes." },
  { sender: "skyler", content: "Welcome to FlyNotes 🛩️ be kind, have fun, and mind the typos." },
  { sender: "nova", content: "Quick tip: add friends from the Friends panel to start a DM." },
  { sender: "pixel", content: "Groups are great for planning stuff — try making one!" },
];

async function main() {
  // Ensure global conversation
  let global = await db.conversation.findFirst({ where: { type: "GLOBAL" } });
  if (!global) {
    global = await db.conversation.create({ data: { type: "GLOBAL", name: "Global" } });
    console.log("Created global conversation:", global.id);
  }

  const hashed = await bcrypt.hash(DEMO_PASSWORD, 10);

  // Create demo users (idempotent)
  const users: Record<string, { id: string }> = {};
  for (const u of DEMO_USERS) {
    let user = await db.user.findUnique({ where: { username: u.username } });
    if (!user) {
      user = await db.user.create({
        data: {
          email: u.email,
          username: u.username,
          name: u.name,
          password: hashed,
          avatarColor: u.avatarColor,
          bio: u.bio,
        },
      });
      console.log("Created user:", user.username);
    } else {
      // ensure password + avatar are set for re-runs
      user = await db.user.update({
        where: { id: user.id },
        data: { password: hashed, avatarColor: u.avatarColor, name: u.name, bio: u.bio },
      });
    }
    users[u.username] = user;

    // Add to global conversation
    await db.conversationMember.upsert({
      where: { conversationId_userId: { conversationId: global.id, userId: user.id } },
      update: {},
      create: { conversationId: global.id, userId: user.id, role: "MEMBER" },
    });
  }

  // Friendships: everyone friends with everyone (skyler-nova, skyler-pixel, skyler-ember, nova-pixel, nova-ember, pixel-ember)
  const pairs = [
    ["skyler", "nova"],
    ["skyler", "pixel"],
    ["skyler", "ember"],
    ["nova", "pixel"],
    ["nova", "ember"],
    ["pixel", "ember"],
  ];
  for (const [a, b] of pairs) {
    const ua = users[a];
    const ub = users[b];
    const existing = await db.friendship.findFirst({
      where: {
        OR: [
          { requesterId: ua.id, receiverId: ub.id },
          { requesterId: ub.id, receiverId: ua.id },
        ],
      },
    });
    if (!existing) {
      await db.friendship.create({
        data: { requesterId: ua.id, receiverId: ub.id, status: "ACCEPTED" },
      });
      console.log(`Friendship: ${a} <-> ${b}`);
    }
    // Create a DM conversation for each pair if not exists
    const dm = await db.conversation.findFirst({
      where: { type: "DM", members: { some: { userId: ua.id } } },
      include: { members: true },
    });
    const hasDM = dm && dm.members.some((m) => m.userId === ub.id);
    if (!hasDM) {
      await db.conversation.create({
        data: {
          type: "DM",
          members: {
            create: [
              { userId: ua.id, role: "MEMBER" },
              { userId: ub.id, role: "MEMBER" },
            ],
          },
        },
      });
    }
  }

  // Global messages (only if none exist yet from these senders to avoid spamming on re-run)
  const existingCount = await db.message.count({ where: { conversationId: global.id } });
  if (existingCount === 0) {
    // spread timestamps over the last couple hours
    const now = Date.now();
    for (let i = 0; i < GLOBAL_MESSAGES.length; i++) {
      const m = GLOBAL_MESSAGES[i];
      const sender = users[m.sender];
      if (!sender) continue;
      const createdAt = new Date(now - (GLOBAL_MESSAGES.length - i) * 4 * 60 * 1000 - Math.random() * 60000);
      await db.message.create({
        data: { conversationId: global.id, senderId: sender.id, content: m.content, createdAt },
      });
    }
    console.log("Seeded global messages");
  } else {
    console.log(`Global already has ${existingCount} messages, skipping message seed`);
  }

  // A sample group owned by skyler with nova & pixel
  const existingGroup = await db.conversation.findFirst({
    where: { type: "GROUP", name: "FlyNotes Beta Crew" },
  });
  if (!existingGroup && users.skyler && users.nova && users.pixel) {
    await db.conversation.create({
      data: {
        type: "GROUP",
        name: "FlyNotes Beta Crew",
        description: "Planning the next release 🚀",
        ownerId: users.skyler.id,
        members: {
          create: [
            { userId: users.skyler.id, role: "OWNER" },
            { userId: users.nova.id, role: "MEMBER" },
            { userId: users.pixel.id, role: "MEMBER" },
          ],
        },
      },
    });
    console.log("Created sample group: FlyNotes Beta Crew");
  }

  console.log("Seed complete.");
  console.log("Demo login: email e.g. skyler@flynotes.app / password: password123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
