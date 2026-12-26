"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "@/i18n/navigation";
import { startBell } from "./bell";

const UnreadContext = createContext(0);

/** How many notifications are unread. */
export const useUnread = () => useContext(UnreadContext);

async function load(signal: AbortSignal) {
  const response = await fetch("/api/unread", { cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as { unread: number }).unread;
}

const uses = ["pointerdown", "keydown", "wheel"] as const;

/**
 * Keeps the number on the bell fresh without loading the page again. `saved` is what the server counted. It is
 * an object, because every answer of the server brings a new one: it counts again even when the number is the same.
 */
export function UnreadProvider({ saved, children }: { saved: { count: number }; children: ReactNode }) {
  const pathname = usePathname();
  const [shown, setShown] = useState({ saved, count: saved.count });
  if (shown.saved !== saved) setShown({ saved, count: saved.count });

  const bell = useRef<ReturnType<typeof startBell>>(null);
  useEffect(() => {
    const current = startBell({ load, show: (count) => setShown({ saved, count }), isVisible: () => document.visibilityState === "visible" });
    bell.current = current;
    for (const name of uses) window.addEventListener(name, current.used, { passive: true });
    document.addEventListener("visibilitychange", current.seen);
    return () => {
      current.stop();
      for (const name of uses) window.removeEventListener(name, current.used);
      document.removeEventListener("visibilitychange", current.seen);
    };
  }, [saved]);

  // The frame around the pages stays when another page opens, so its number does too.
  const openPage = useRef(pathname);
  useEffect(() => {
    if (openPage.current === pathname) return;
    openPage.current = pathname;
    bell.current?.opened();
  }, [pathname]);

  return <UnreadContext value={shown.count}>{children}</UnreadContext>;
}
