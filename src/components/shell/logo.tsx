import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** The name with its window: the only place where a lamp is just a lamp. */
export function Logo({ href, onDusk }: { href: string; onDusk?: boolean }) {
  const t = useTranslations("brand");
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-2.5 rounded-control font-display text-[1.85rem] font-extrabold leading-none">
      <svg viewBox="0 0 22 28" className="h-7" aria-hidden>
        <rect x="1" y="1" width="20" height="26" rx="2" fill="#ffb938" stroke={onDusk ? "#fff" : "#10243a"} strokeWidth="2" />
        <path d="M11 1v26M1 16.500h20" stroke={onDusk ? "#1f4564" : "#10243a"} strokeWidth="1.800" />
      </svg>
      {t("name")}
    </Link>
  );
}
