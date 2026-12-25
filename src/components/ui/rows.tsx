import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { Light as LightState } from "@/server/queries/properties";
import { buttonClass } from "./button";
import { Light, Urgent } from "./marks";

export function Rows({ children, strong }: { children: ReactNode; /** For what waits for this person. */ strong?: boolean }) {
  return <ul className={`@container divide-y divide-line ${strong ? "rounded-control border border-line bg-white px-4 sm:px-6" : "border-y border-line"}`}>{children}</ul>;
}

/** Mark, text and button beside each other, as far as there is room. */
export const rowColumns = {
  row: "grid items-center gap-x-4 gap-y-3 py-4 @min-[13rem]:grid-cols-[auto_minmax(0,1fr)] @lg:grid-cols-[auto_minmax(0,1fr)_auto] @lg:gap-x-5",
  action: "justify-self-start @min-[13rem]:col-start-2 @lg:col-start-3",
};

type RowProps = {
  href: string;
  /** The unit's plate, or the icon of a trade. */
  mark?: ReactNode;
  title: string;
  urgent?: boolean;
  place?: ReactNode;
  light?: LightState;
  /** What happens next, in words. */
  step?: ReactNode;
  /** Shown as a button. The whole row is one link, so there is a single thing to press. */
  action?: string;
};

export function Row({ href, mark, title, urgent, place, light, step, action }: RowProps) {
  return (
    <li>
      <Link href={href} className={`group ${rowColumns.row}`}>
        <span className="self-start pt-0.5">{mark}</span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span dir="auto" className="text-lg font-semibold leading-snug underline-offset-4 wrap-anywhere group-hover:underline">
              {title}
            </span>
            {urgent && <Urgent />}
          </span>
          {place && <span className="block text-muted">{place}</span>}
          {step && (
            <span className="mt-1 flex items-start gap-2.5">
              {light && <Light state={light} className="mt-1.5" />}
              <span>{step}</span>
            </span>
          )}
        </span>
        {action && <span className={buttonClass("primary", `group-hover:bg-plate-deep ${rowColumns.action}`)}>{action}</span>}
      </Link>
    </li>
  );
}
