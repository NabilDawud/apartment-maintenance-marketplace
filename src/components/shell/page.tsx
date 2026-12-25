import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

type Props = { title: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; intro?: ReactNode; narrow?: boolean; children: ReactNode };

/** The frame of every page in the app: way back, title, main actions, content. Forms use `narrow`. */
export function Page({ title, back, actions, intro, narrow, children }: Props) {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 pt-6 sm:px-8 lg:pt-10">
      {back && (
        <Link href={back.href} className="-ms-1 mb-2 inline-flex min-h-11 items-center gap-2 rounded-control px-1 text-muted hover:text-ink">
          <ArrowLeft aria-hidden className="size-5 rtl:-scale-x-100" />
          {back.label}
        </Link>
      )}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-title">{title}</h1>
          {intro && <div className="mt-2 max-w-prose text-muted">{intro}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
      </div>
      {narrow ? <div className="max-w-2xl">{children}</div> : children}
    </div>
  );
}

/** An empty list says what will appear there, and offers the next step. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-y border-line py-8">
      <p className="max-w-prose text-muted">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Section({ title, id, actions, children, className = "" }: { title: ReactNode; id?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`mt-12 first:mt-0 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-section">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-control border border-line bg-white p-5 sm:p-7 ${className}`}>{children}</div>;
}
