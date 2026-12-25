import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";

type Tab = { href: ComponentProps<typeof Link>["href"]; label: string; active: boolean };

/** Views of one page, each with its own address. */
export function Tabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  return (
    <nav aria-label={label} className="no-scrollbar mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((tab) => (
        <Link
          key={tab.label}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className="-mb-px flex min-h-12 shrink-0 items-center border-b-[3px] border-transparent px-4 font-medium text-muted -outline-offset-3 hover:text-ink aria-[current=page]:border-plate aria-[current=page]:text-ink"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
