import type { ReactNode } from "react";

/** Labels with their values, each on its own line. Text that people wrote belongs in a `<bdi>`. */
export function Facts({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <dl className={`grid gap-x-8 ${className}`}>{children}</dl>;
}

export function Fact({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 border-t border-line py-3 ${className}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="whitespace-pre-line wrap-anywhere">{children}</dd>
    </div>
  );
}
