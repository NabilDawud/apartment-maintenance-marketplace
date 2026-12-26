"use client";

import type { Role } from "@prisma/client";
import { Bell, Building2, ClipboardList, DoorOpen, HardHat, House, IdCard, Megaphone, UserRound, UserRoundCheck, Users, Wrench, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useUnread } from "./unread";

type Key = "home" | "requests" | "jobs" | "tenders" | "buildings" | "units" | "unitsMany" | "workers" | "people" | "reviews" | "profile" | "notifications" | "account";
type Item = { href: string; key: Key; icon: LucideIcon };

const home: Item = { href: "/dashboard", key: "home", icon: House };
const requests: Item = { href: "/requests", key: "requests", icon: ClipboardList };
const workers: Item = { href: "/workers", key: "workers", icon: HardHat };

const items: Record<Role, Item[]> = {
  OWNER: [home, requests, { href: "/properties", key: "buildings", icon: Building2 }, workers],
  TENANT: [home, requests, { href: "/properties", key: "units", icon: DoorOpen }, workers],
  WORKER: [home, { href: "/tenders", key: "tenders", icon: Megaphone }, { href: "/requests", key: "jobs", icon: Wrench }, { href: "/profile", key: "profile", icon: IdCard }],
  SUPER_ADMIN: [home, { href: "/reviews", key: "reviews", icon: UserRoundCheck }, requests, { href: "/people", key: "people", icon: Users }],
};

const notifications: Item = { href: "/notifications", key: "notifications", icon: Bell };
const account: Item = { href: "/account", key: "account", icon: UserRound };

const itemsFor = ({ role, manyUnits }: Menu) => (manyUnits ? items[role].map((item) => (item.key === "units" ? { ...item, key: "unitsMany" as const } : item)) : items[role]);

type Menu = { role: Role; /** The tenant rents more than one unit. */ manyUnits: boolean };

function useIsHere() {
  const pathname = usePathname();
  return (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? ("page" as const) : undefined);
}

function Unread({ count, className = "" }: { count: number; className?: string }) {
  const t = useTranslations("nav");
  if (!count) return null;
  return (
    <span className={`min-w-6 rounded-full bg-plate px-1.5 text-center text-[0.8125rem] font-semibold leading-6 text-white in-aria-[current=page]:bg-white in-aria-[current=page]:text-plate ${className}`}>
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{t("unread", { count })}</span>
    </span>
  );
}

/** The menu beside the page on wide screens. */
export function SideMenu(menu: Menu) {
  const unread = useUnread();
  const t = useTranslations("nav");
  const isHere = useIsHere();
  return (
    <nav aria-label={t("label")} className="grid gap-1">
      {[...itemsFor(menu), notifications, account].map(({ href, key, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isHere(href)}
          className="flex min-h-12 items-center gap-3.5 rounded-plate px-4 font-medium hover:bg-page aria-[current=page]:bg-plate aria-[current=page]:text-white aria-[current=page]:shadow-[inset_0_0_0_2px_var(--color-plate),inset_0_0_0_3.5px_#fff]"
        >
          <Icon aria-hidden className="size-5 shrink-0" />
          <span className="flex-1">{t(key)}</span>
          {key === "notifications" && <Unread count={unread} />}
        </Link>
      ))}
    </nav>
  );
}

/** The menu at the thumb on phones. */
export function BottomMenu(menu: Menu) {
  const t = useTranslations("nav");
  const isHere = useIsHere();
  return (
    <nav aria-label={t("label")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      {itemsFor(menu).map(({ href, key, icon: Icon }) => (
        <Link key={href} href={href} aria-current={isHere(href)} className="group grid min-h-16 content-center justify-items-center gap-0.5 px-[4px] text-[min(0.8125rem,4.5vw)] font-medium leading-5 text-muted aria-[current=page]:text-plate max-[22rem]:text-[min(0.75rem,4.5vw)]">
          <span className="grid h-7 w-12 place-items-center rounded-plate group-aria-[current=page]:bg-plate group-aria-[current=page]:text-white">
            <Icon aria-hidden className="size-5" />
          </span>
          <span className="max-w-full hyphens-auto text-center">{t(key)}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Notifications and account at the top on phones. */
export function TopLinks() {
  const unread = useUnread();
  const t = useTranslations("nav");
  const isHere = useIsHere();
  return (
    <div className="flex min-w-0">
      {[notifications, account].map(({ href, key, icon: Icon }) => (
        <Link key={href} href={href} aria-current={isHere(href)} aria-label={key === "notifications" && unread ? `${t(key)}: ${t("unread", { count: unread })}` : t(key)} className="relative grid size-11 place-items-center rounded-control aria-[current=page]:text-plate">
          <Icon aria-hidden className="size-6" />
          {key === "notifications" && unread > 0 && (
            <span aria-hidden className="absolute end-0 top-0.5 min-w-5 rounded-full bg-plate px-1 text-center text-[0.75rem] font-semibold leading-5 text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}
