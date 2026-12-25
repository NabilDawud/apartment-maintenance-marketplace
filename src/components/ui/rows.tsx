import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { Light as LightState } from "@/server/queries/properties";
import { buttonClass } from "./button";
import { Light, Urgent } from "./marks";

export function Rows({ children, strong }: { children: ReactNode; /** For what waits for this person. */ strong?: boolean }) {
  return <ul className={strong ? "divide-y divide-line rounded-control border border-line bg-white px-4 sm:px-6" : "divide-y divide-line border-y border-line"}>{children}</ul>;
}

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
      <Link href={href} className="group grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5">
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
        {action && <span className={buttonClass("primary", "col-start-2 justify-self-start group-hover:bg-plate-deep sm:col-start-3")}>{action}</span>}
      </Link>
    </li>
  );
}
