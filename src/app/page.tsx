import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Providers } from "@/components/providers";
import { AuthScreen } from "@/components/auth/auth-screen";
import { ChatApp } from "@/components/app/chat-app";

export default async function Home() {
  const session = await getServerSession(authOptions);
  return (
    <Providers session={session}>
      {session ? <ChatApp /> : <AuthScreen />}
    </Providers>
  );
}
