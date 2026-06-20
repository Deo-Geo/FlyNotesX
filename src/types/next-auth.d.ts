import NextAuth from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string | null;
      username: string;
      avatarColor: string;
    };
  }
  interface User {
    id: string;
    username: string;
    avatarColor: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    username: string;
    avatarColor: string;
  }
}
