import type { ReactNode } from "react";

/** A heading, a sentence about it, and what to do. */
export function AuthStep({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <>
      <h1 className="text-title">{title}</h1>
      {intro && <div className="mt-2 text-muted">{intro}</div>}
      <div className="mt-7">{children}</div>
    </>
  );
}
