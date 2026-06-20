// Shared types for FlyNotes

export type ConversationType = "GLOBAL" | "DM" | "GROUP";
export type FriendshipStatus = "PENDING" | "ACCEPTED" | "DECLINED";
export type MemberRole = "OWNER" | "ADMIN" | "MEMBER";

export interface SafeUser {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarColor: string;
  bio: string | null;
}

export interface FriendUser extends SafeUser {
  friendshipId: string;
  direction: "outgoing" | "incoming";
  status: FriendshipStatus;
}

export interface ConversationSummary {
  id: string;
  type: ConversationType;
  name: string | null;
  description: string | null;
  ownerId: string | null;
  // For DM: the other participant
  peer?: SafeUser;
  // For GROUP: member count + members preview
  memberCount?: number;
  members?: SafeUser[];
  // last message preview
  lastMessage?: {
    content: string;
    createdAt: string;
    senderUsername: string;
  } | null;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderUsername: string;
  senderAvatarColor: string;
  senderName: string | null;
  content: string;
  createdAt: string;
}

// Socket payload shapes (shared between mini-service and client)
export interface SocketMessagePayload {
  id: string;
  conversationId: string;
  conversationType: ConversationType;
  senderId: string;
  senderUsername: string;
  senderAvatarColor: string;
  senderName: string | null;
  content: string;
  createdAt: string;
}

export interface SocketTypingPayload {
  conversationId: string;
  conversationType: ConversationType;
  userId: string;
  username: string;
}

export interface SocketPresencePayload {
  userId: string;
  username: string;
  online: boolean;
}
