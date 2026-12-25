import type { ReactNode } from "react";
import { PlainFacade } from "../building/facade";
import { Skyline } from "../building/skyline";
import { PublicHeader } from "../shell/public-header";
import { AuthStep } from "./step";

/** Login, registration and invitations: the form on one side, the building at dusk on the other. Without a title, the children bring their own steps. */
export function AuthFrame({ title, intro, children, lit = 3 }: { title?: string; intro?: ReactNode; children: ReactNode; lit?: number }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      <div className="flex flex-col">
        <PublicHeader />
        <main id="content" tabIndex={-1} className="mx-auto w-full max-w-lg px-5 pb-16 pt-6 outline-none sm:px-8 lg:my-auto lg:pt-0">
          {title ? (
            <AuthStep title={title} intro={intro}>
              {children}
            </AuthStep>
          ) : (
            children
          )}
        </main>
      </div>
      <div aria-hidden className="hidden lg:block">
        <div className="dusk sticky top-0 flex h-dvh items-end justify-center overflow-hidden border-b-8 border-wall-deep">
          <Skyline />
          <div className="relative">
            <PlainFacade lit={lit} busy={2} className="[--window:clamp(3.5rem,11vh,6rem)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
