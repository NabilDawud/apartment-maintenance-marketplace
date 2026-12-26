"use client";

import { LogOut } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { getPathname } from "@/i18n/navigation";
import { forgetDevice } from "../device/device";
import { useToast } from "../ui/toast";

export function LogOutButton({ className = "" }: { className?: string }) {
  const t = useTranslations("nav");
  const errors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const [pending, setPending] = useState(false);

  async function logOut() {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      if (!response.ok) throw new Error(String(response.status));
      // The server already sends nothing to this browser any more. This also ends it in the browser itself, unless that takes long.
      await Promise.race([forgetDevice().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2000))]);
      // A full page load also forgets the pages kept in memory.
      window.location.assign(getPathname({ href: "/", locale }));
    } catch {
      setPending(false);
      toast(errors("FAILED"), "problem");
    }
  }

  return (
    <button type="button" onClick={logOut} aria-disabled={pending} className={`inline-flex min-h-11 items-center gap-3 rounded-control px-4 font-medium hover:bg-page ${className}`}>
      <LogOut aria-hidden className="size-5 rtl:-scale-x-100" />
      {t("logOut")}
    </button>
  );
}
