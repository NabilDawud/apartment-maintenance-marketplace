"use client";

import { Copy, Link2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { buttonClass } from "./button";
import { useToast } from "./toast";

/** Whether the text is on the clipboard now. */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Browsers refuse the clipboard on addresses without https.
    const field = document.createElement("textarea");
    field.value = text;
    document.body.append(field);
    field.select();
    const isCopied = document.execCommand("copy");
    field.remove();
    return isCopied;
  }
}

/** Copies a unit's code, or the link that opens it. */
export function CopyButton({ code, kind, label, about }: { code: string; kind: "code" | "link"; label: string; /** Which unit, for people who hear the page. */ about: string }) {
  const t = useTranslations("ui");
  const locale = useLocale();
  const toast = useToast();
  const Icon = kind === "code" ? Copy : Link2;
  return (
    <button
      type="button"
      aria-label={`${label}: ${about}`}
      className={buttonClass("secondary", "px-3.5!")}
      onClick={async () => {
        const isCopied = await copy(kind === "code" ? code : window.location.origin + getPathname({ href: `/join/${code}`, locale }));
        if (isCopied) toast(t("copied"));
        else toast(t("notCopied"), "problem");
      }}
    >
      <Icon aria-hidden className="size-5" />
      {label}
    </button>
  );
}
