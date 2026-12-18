import type { Metadata } from "next";
import { ChatPage } from "@/components/chat/chat-page";

export const metadata: Metadata = { title: "Chat — Studia" };

export default function Page() {
  return <ChatPage />;
}
