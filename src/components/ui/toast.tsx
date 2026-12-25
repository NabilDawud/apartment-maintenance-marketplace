"use client";

import { Check, TriangleAlert } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Tone = "done" | "problem";

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {});

/** Shows a short message that disappears by itself: a confirmation, unless it says otherwise. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ text: string; tone: Tone; id: number } | null>(null);
  const count = useRef(0);
  const show = useCallback((text: string, tone: Tone = "done") => setMessage({ text, tone, id: ++count.current }), []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  const Icon = message?.tone === "problem" ? TriangleAlert : Check;
  return (
    <ToastContext value={show}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-8">
        {message && (
          <p key={message.id} className="flex items-center gap-2.5 rounded-control bg-ink px-5 py-3 font-medium text-white">
            <Icon aria-hidden className="size-5 shrink-0" />
            {message.text}
          </p>
        )}
      </div>
    </ToastContext>
  );
}
