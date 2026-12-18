"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion, useAnimationControls } from "motion/react";
import { ArrowRight, Loader2, Lock } from "lucide-react";
import { StudiaBackground } from "@/components/background";
import { Glass } from "@/components/glass";

/** The door: asked once per browser, then Studia remembers it (see src/proxy.ts). */
export default function Unlock() {
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "wrong" | "open">("idle");
  const shake = useAnimationControls();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim() || state === "checking" || state === "open") return;
    setState("checking");
    const res = await fetch("/api/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    if (res?.ok) {
      setState("open");
      const next = new URLSearchParams(window.location.search).get("next");
      // Only paths inside Studia.
      const to = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
      setTimeout(() => window.location.replace(to), 500);
      return;
    }
    setState("wrong");
    setPassword("");
    input.current?.focus();
    void shake.start({ x: [0, -14, 12, -8, 6, 0], transition: { duration: 0.45 } });
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-5">
      <StudiaBackground color="#A06CD5" />
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-sm"
      >
        <motion.div animate={shake}>
          <Glass radius={28} frost={0.6}>
            <form onSubmit={submit} className="flex flex-col items-center px-7 pt-9 pb-7 text-center">
              <motion.div
                animate={state === "open" ? { scale: [1, 1.15, 0], rotate: [0, -10, 0], opacity: [1, 1, 0] } : { y: [0, -4, 0] }}
                transition={state === "open" ? { duration: 0.5 } : { duration: 3, repeat: Infinity, ease: "easeInOut" }}
                className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15"
              >
                <Lock className="size-6" />
              </motion.div>
              <h1 className="text-2xl font-bold tracking-tight">Studia</h1>
              <p className="mt-1.5 text-sm text-muted-foreground">Enter the password to open Studia. You&rsquo;ll only need it once on this device.</p>

              <label htmlFor="password" className="sr-only">
                Password
              </label>
              <div className="relative mt-6 w-full">
                <input
                  ref={input}
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (state === "wrong") setState("idle");
                  }}
                  placeholder="Password"
                  aria-invalid={state === "wrong"}
                  aria-describedby="password-help"
                  className="h-12 w-full rounded-2xl border border-white/10 bg-black/40 px-4 pr-14 text-[15px] outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-white/30 aria-invalid:border-red-400/60"
                />
                <button
                  type="submit"
                  aria-label="Open Studia"
                  disabled={!password.trim() || state === "checking" || state === "open"}
                  className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-xl bg-white text-background transition-opacity disabled:opacity-40"
                >
                  {state === "checking" || state === "open" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ArrowRight className="size-4" />
                  )}
                </button>
              </div>
              <p id="password-help" role="status" className="mt-3 h-4 text-xs text-red-300">
                {state === "wrong" ? "That's not it. Try again." : ""}
              </p>
            </form>
          </Glass>
        </motion.div>
      </motion.div>
    </main>
  );
}
