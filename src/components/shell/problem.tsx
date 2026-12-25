import type { ReactNode } from "react";
import { Light } from "../ui/marks";

export function Problem({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="mx-auto grid min-h-[70dvh] max-w-xl content-center px-5 py-16 sm:px-8">
      <Light state="dark" className="ms-1 scale-[2.2] origin-bottom-left rtl:origin-bottom-right" />
      <h1 className="mt-6 text-title">{title}</h1>
      <p className="mt-2 text-lg text-muted">{text}</p>
      <div className="mt-7 flex flex-wrap gap-3">{children}</div>
    </div>
  );
}
