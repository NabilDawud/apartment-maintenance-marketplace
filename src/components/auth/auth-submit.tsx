import { LoaderCircle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClass } from "../ui/button";
import { Sending } from "../ui/sending";

export function AuthSubmit({ pending, error, className = "min-h-12 w-full", children }: { pending: boolean; error: string | null; className?: string; children: ReactNode }) {
  return (
    <>
      <div role="alert" className="empty:hidden">
        {error && (
          <p className="flex gap-3 rounded-control bg-bad-wash px-4 py-3 text-bad-deep">
            <TriangleAlert aria-hidden className="mt-1 size-5 shrink-0" />
            {error}
          </p>
        )}
      </div>
      <button type="submit" aria-disabled={pending} className={buttonClass("primary", `${className} ${pending ? "opacity-70" : ""}`)}>
        {children}
        {pending && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
      </button>
      <Sending pending={pending} />
    </>
  );
}
