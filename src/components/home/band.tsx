import type { ReactNode } from "react";
import { PAGE_ROWS } from "@/domain/lists";
import { Skyline } from "../building/skyline";
import { ButtonLink } from "../ui/button";

/** The top of the home page: how much waits for you, and the building where it waits. */
export function HomeBand({ title, text, children, scene }: { title: string; text?: ReactNode; children?: ReactNode; scene: ReactNode }) {
  return (
    <section className="dusk relative overflow-hidden border-b-8 border-wall-deep">
      <Skyline />
      <div className="relative mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-5 pt-8 sm:px-8 lg:min-h-80 lg:grid-cols-[minmax(min(42%,22rem),1fr)_minmax(0,auto)] lg:pt-12">
        <div className="lg:pb-20">
          <h1 className="max-w-[14em] text-title">{title}</h1>
          {text && <div className="mt-2 max-w-prose">{text}</div>}
          {children && <div className="mt-6">{children}</div>}
        </div>
        <div className="no-scrollbar -mx-5 flex max-w-[calc(100%+2.5rem)] items-end gap-8 self-end overflow-x-auto px-5 pt-6 sm:mx-0 sm:max-w-full sm:px-6">{scene}</div>
      </div>
    </section>
  );
}

export function HomeContent({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-10 sm:px-8">{children}</div>;
}

/** Under a list that is too long for the home page: the way to all of it, and how many there are. */
export function RestLink({ of, href, children }: { of: unknown[]; href: string; children: ReactNode }) {
  if (of.length <= PAGE_ROWS) return null;
  return (
    <ButtonLink href={href} look="quiet" className="mt-3 -ms-2">
      {children} ({of.length})
    </ButtonLink>
  );
}
