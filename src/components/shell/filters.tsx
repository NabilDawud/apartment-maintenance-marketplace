import type { ComponentProps, ReactNode } from "react";
import { Link } from "@/i18n/navigation";

type Filter = { href: ComponentProps<typeof Link>["href"]; label: string; icon?: ReactNode; active: boolean };

/** Narrows a list down. All choices stay in view, also on phones. */
export function Filters({ label, filters }: { label: string; filters: Filter[] }) {
  return (
    <nav aria-label={label} className="mb-6 flex flex-wrap gap-2.5">
      {filters.map((filter) => (
        <Link
          key={filter.label}
          href={filter.href}
          scroll={false}
          aria-current={filter.active ? "true" : undefined}
          className="inline-flex min-h-11 items-center gap-2.5 rounded-control border-[1.5px] border-field bg-white px-4 font-medium transition-colors hover:border-ink aria-[current=true]:border-plate aria-[current=true]:bg-plate aria-[current=true]:text-white"
        >
          {filter.icon}
          {filter.label}
        </Link>
      ))}
    </nav>
  );
}
