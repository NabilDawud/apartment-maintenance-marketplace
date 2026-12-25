"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type MouseEvent, type ReactNode, type Ref } from "react";

export const closeDialog = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest("dialog")?.close();

type Props = { ref: Ref<HTMLDialogElement>; title: ReactNode; onClose?: () => void; children: ReactNode };

/** The browser's own dialog. It handles focus, Escape and the page behind it. */
export function DialogBox({ ref, title, onClose, children }: Props) {
  const t = useTranslations("ui");
  const id = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      // A press on the page behind closes it. Not a click: selecting text and letting go outside would count as one.
      onMouseDown={(event) => event.target === event.currentTarget && closeDialog(event)}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-control bg-white text-start text-ink"
    >
      <div className="p-6 sm:p-7">
        <div className="mb-3 flex items-start justify-between gap-4">
          <h2 id={id} className="text-section">
            {title}
          </h2>
          <button type="button" onClick={closeDialog} aria-label={t("close")} className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-control hover:bg-page">
            <X aria-hidden className="size-6" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
