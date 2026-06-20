import type {
  ChatMessage,
  ConversationSummary,
  FriendUser,
  SafeUser,
} from "@/lib/types";

async function jsonFetch<T>(
  input: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(input, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    credentials: "include",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && "error" in data
        ? (data as any).error
        : null) ?? `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
export interface UserSearchResult extends SafeUser {
  friendshipStatus: "PENDING" | "ACCEPTED" | null;
  direction: "outgoing" | "incoming" | null;
}

export const searchUsers = (q: string) =>
  jsonFetch<UserSearchResult[]>(`/api/users/search?q=${encodeURIComponent(q)}`);

// ---------------------------------------------------------------------------
// Friends
// ---------------------------------------------------------------------------
export interface FriendsResponse {
  friends: FriendUser[];
  pending: FriendUser[];
  outgoing: FriendUser[];
}

export const getFriends = () =>
  jsonFetch<FriendsResponse>("/api/friends");

export const sendFriendRequest = (userId: string) =>
  jsonFetch<{ friendshipId: string; status: string; dmConversationId?: string }>(
    "/api/friends/request",
    { method: "POST", body: JSON.stringify({ userId }) }
  );

export const acceptFriendRequest = (friendshipId: string) =>
  jsonFetch<{ status: string; dmConversationId: string }>(
    "/api/friends/accept",
    { method: "POST", body: JSON.stringify({ friendshipId }) }
  );

export const rejectFriendRequest = (friendshipId: string) =>
  jsonFetch<{ ok: boolean }>("/api/friends/reject", {
    method: "POST",
    body: JSON.stringify({ friendshipId }),
  });

export const removeFriend = (friendshipId: string) =>
  jsonFetch<{ ok: boolean }>("/api/friends/remove", {
    method: "POST",
    body: JSON.stringify({ friendshipId }),
  });

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------
export const getGlobalConversationId = () =>
  jsonFetch<{ id: string }>("/api/conversations/global");

export const getConversations = () =>
  jsonFetch<ConversationSummary[]>("/api/conversations");

export const getOrCreateDM = (userId: string) =>
  jsonFetch<{ conversationId: string }>("/api/conversations/dm", {
    method: "POST",
    body: JSON.stringify({ userId }),
  });

export const getMessages = (
  conversationId: string,
  cursor?: string,
  limit = 50
) => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  return jsonFetch<ChatMessage[]>(
    `/api/conversations/${conversationId}/messages?${params.toString()}`
  );
};

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------
export const createGroup = (input: {
  name: string;
  description?: string;
  memberIds: string[];
}) =>
  jsonFetch<ConversationSummary>("/api/groups", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const getGroup = (id: string) =>
  jsonFetch<ConversationSummary>(`/api/groups/${id}`);

export const addGroupMember = (groupId: string, userId: string) =>
  jsonFetch<{ ok: boolean }>(`/api/groups/${groupId}/members`, {
    method: "POST",
    body: JSON.stringify({ userId }),
  });

export const removeGroupMember = (groupId: string, userId: string) =>
  jsonFetch<{ ok: boolean }>(
    `/api/groups/${groupId}/members?userId=${encodeURIComponent(userId)}`,
    { method: "DELETE" }
  );

export const leaveGroup = (groupId: string) =>
  jsonFetch<{ ok: boolean }>(`/api/groups/${groupId}/leave`, {
    method: "POST",
  });

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------
export const registerUser = (input: {
  email: string;
  username: string;
  name?: string;
  password: string;
}) =>
  jsonFetch<{ id: string; email: string; username: string; avatarColor: string }>(
    "/api/auth/register",
    { method: "POST", body: JSON.stringify(input) }
  );

export const getSocketToken = () =>
  jsonFetch<{ userId: string; username: string; avatarColor: string }>(
    "/api/auth/socket-token"
  );

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------
export const queryKeys = {
  conversations: ["conversations"] as const,
  friends: ["friends"] as const,
  messages: (conversationId: string) => ["messages", conversationId] as const,
  group: (id: string) => ["group", id] as const,
  userSearch: (q: string) => ["user-search", q] as const,
};
