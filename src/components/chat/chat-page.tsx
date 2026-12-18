"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ChatApp } from "@/components/chat/chat-app";
import type { Buddy } from "@/lib/buddy";

const KEY = "studia.buddy";

// Read the saved buddy from the browser. On the server there is none yet (undefined).
const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener("studia:buddy", onChange); // same-tab changes (e.g. a rename)
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("studia:buddy", onChange);
  };
};

export function ChatPage() {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY),
    () => undefined,
  );
  const buddy = useMemo<Buddy | null>(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Buddy;
    } catch {
      return null;
    }
  }, [raw]);
  const router = useRouter();

  // No buddy yet: create one first.
  useEffect(() => {
    if (raw === null) router.replace("/");
  }, [raw, router]);

  if (!buddy) return <div className="h-dvh bg-background" />;
  return <ChatApp buddy={buddy} />;
}
